// Quester route planner.
//
// Goal, in order of priority:
//   1. as few map changes as possible,
//   2. never kill the same monsters twice: accept every quest that needs a monster
//      before you hunt it, so one hunting trip covers all of them.
//
// The planner is a greedy simulation over the map graph. From the current map it
// does everything possible there (turn in, accept, hunt), then moves to the map
// with the best score: distance in map changes minus a bonus for how much can be
// done there, plus a penalty for hunting somewhere while another quest that needs
// the same monsters is still waiting to be picked up.

import { GATHER } from "./gather.js";

// Boats and other links that are not ordinary portals: [from, to, cost].
const TRANSPORT = [
  ["000000060", "010000000", 4], // Southperry -> Lith Harbor (one way)
  ["010002090", "020000012", 5], // Ellinia Station -> Orbis Station
  ["020000012", "010002090", 5], // Orbis Station -> Ellinia Station
  // Jump quests: an NPC lets you in, and one inside lets you out again.
  ...[
    ["010002000", "010002040", "010002041"], // Ellinia: Forest of Patience, step 1-2
    ["010002000", "010002042", "010002044"], // step 3-5
    ["010005000", "010005040", "010005041"], // Sleepywood: Deep Forest of Patience, step 1-2
    ["010005000", "010005042", "010005043"], // step 3-4
    ["010005000", "010005044", "010005046"], // step 5-7
    ["010003060", "010003100", "010003102"], // Subway Ticketing Booth: construction site B1
    ["010003060", "010003103", "010003105"], // B2
    ["010003060", "010003106", "010003109"], // B3
  ].flatMap(([town, first, last]) => [[town, first, 1], [last, town, 1]]),
];
const UNKNOWN_RATE = 0.05; // assumed drop rate when no source of the item has a known one
const UNREACHABLE = 40; // cost when no path is known (e.g. return scroll / taxi)

export function createPlanner(data) {
  const { maps, quests, npcs, drops, mobs } = data;
  const qById = new Map(quests.map((q) => [q.id, q]));

  // ---- graph ---------------------------------------------------------------
  const adj = new Map();
  const link = (a, b, w) => {
    if (!maps[a] || !maps[b]) return;
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a).push([b, w]);
  };
  for (const [id, m] of Object.entries(maps))
    for (const b of m.a) {
      link(id, b, 1);
      link(b, id, 1); // portals are two-way in practice
    }
  for (const [a, b, w] of TRANSPORT) link(a, b, w);

  const distCache = new Map();
  function distFrom(src) {
    if (distCache.has(src)) return distCache.get(src);
    const dist = new Map([[src, 0]]);
    const prev = new Map();
    // Small graph: a simple bucket queue is plenty.
    const buckets = [[src]];
    for (let d = 0; d < buckets.length; d++) {
      for (const u of buckets[d] || []) {
        if (dist.get(u) !== d) continue;
        for (const [v, w] of adj.get(u) || []) {
          const nd = d + w;
          if (nd < (dist.get(v) ?? Infinity)) {
            dist.set(v, nd);
            prev.set(v, u);
            (buckets[nd] ||= []).push(v);
          }
        }
      }
    }
    const r = { dist, prev };
    distCache.set(src, r);
    return r;
  }
  const dist = (a, b) => {
    if (a == null || b == null || a === b) return 0;
    const d = distFrom(a).dist.get(b);
    if (d != null) return d;
    // Different regions with no known link: treat as a long trip.
    return UNREACHABLE + (maps[a]?.r === maps[b]?.r ? 0 : 10);
  };
  function path(a, b) {
    const { prev } = distFrom(a);
    if (a === b) return [a];
    if (!prev.has(b)) return null;
    const out = [b];
    while (out[out.length - 1] !== a) out.push(prev.get(out[out.length - 1]));
    return out.reverse();
  }

  // ---- where can each objective be done? -----------------------------------
  const mobMaps = new Map(); // mobId -> [[mapId, count]]
  for (const [id, m] of Object.entries(maps))
    for (const [mob, n] of m.m || []) {
      const k = String(mob);
      if (!mobMaps.has(k)) mobMaps.set(k, []);
      mobMaps.get(k).push([id, n]);
    }
  const givenItems = new Set(); // items handed out by quests themselves
  for (const q of quests) {
    for (const i of q.give) givenItems.add(i);
    for (const [i] of q.get) givenItems.add(i);
  }

  // Where an item comes from when no drop table has it (see gather.js), or null.
  const gatherOf = (need) => (need.k === "item" && GATHER[need.id]) || null;

  // Monsters that drop an item, best rate first; p is null when the rate is not known.
  const mobSources = (id) => {
    const known = Object.entries(drops[id] || {}).sort((a, b) => b[1] - a[1]).map(([mob, p]) => ({ mob, p: p || null })); // 0: drops it, rate not known
    return known.length ? known : (GATHER[id]?.mobs || []).map((mob) => ({ mob, p: null }));
  };

  // For a source with an unknown rate: as rare as the rarest known source of the item, so a
  // source with a better known rate wins.
  const unknownRate = (id) => {
    const known = Object.values(drops[id] || {}).filter(Boolean);
    return known.length ? Math.min(...known) : UNKNOWN_RATE;
  };

  // Returns Map(mapId -> {mobs:[mobId], rate, gather, objs}) for a need, or null if it cannot be hunted.
  // gather: the item is collected there without hunting; objs is how many objects give it (null: not known).
  // Best map first.
  const needMapsCache = new Map();
  function needMaps(need) {
    const key = need.k + need.id;
    if (needMapsCache.has(key)) return needMapsCache.get(key);
    const out = new Map();
    // Bosses can have a second id for the one that stands on the map (King Clang).
    const sameName = (mob) => Object.keys(mobs).find((m) => mobs[m].name === mobs[mob]?.name && mobMaps.has(m));
    const add = (mob, p) => {
      for (const [mapId, n] of mobMaps.get(String(mob)) || mobMaps.get(sameName(mob)) || []) {
        const e = out.get(mapId) || { mobs: [], rate: 0 };
        e.mobs.push(String(mob));
        e.rate += p * n;
        out.set(mapId, e);
      }
    };
    if (need.k === "mob") add(need.id, 1);
    else for (const { mob, p } of mobSources(need.id)) add(mob, p ?? unknownRate(need.id));
    for (const [mapId, n] of Object.entries(gatherOf(need)?.maps || {})) {
      if (!maps[mapId]) continue;
      const e = out.get(mapId) || { mobs: [], rate: 0 };
      e.objs = n;
      e.gather = true;
      e.rate += n || 1;
      out.set(mapId, e);
    }
    const r = out.size ? new Map([...out].sort((a, b) => b[1].rate - a[1].rate)) : null;
    needMapsCache.set(key, r);
    return r;
  }
  const needKind = (need) => {
    if (need.k === "mob") return needMaps(need) ? "hunt" : "unknown";
    if (needMaps(need)) return "hunt";
    if (givenItems.has(need.id)) return "quest";
    return "other";
  };

  // New characters start on Maple Island, then Victoria Island, then Ossyria.
  const REGION_ORDER = ["MapleIsland", "VictoriaIsland", "Ossyria"];
  const regionRank = (q) => {
    const i = REGION_ORDER.indexOf(q.region);
    return i < 0 ? REGION_ORDER.length : i;
  };
  const npcMaps = (name) => (name && npcs[name]?.maps?.length ? npcs[name].maps : null);

  // ---- plan ----------------------------------------------------------------
  function plan(selectedIds, opts = {}) {
    // Level handling: "progressive" (default) only offers quests up to your level and
    // raises the level when nothing else is left; "ignore" plans everything at once.
    const progressive = opts.levelMode !== "ignore";
    let cap = progressive ? Math.max(1, opts.level ?? 1) : Infinity;
    const selected = new Set(selectedIds.filter((id) => qById.has(id)));
    const skipped = [];
    // A quest's prerequisites that are not selected are assumed done already.
    const done = new Set();
    const active = new Map(); // id -> Set(index of open needs)
    const remaining = new Set(selected);

    const prereqsMet = (q) => q.pre.every((p) => done.has(p) || !selected.has(p));
    const acceptable = (q) => remaining.has(q.id) && !active.has(q.id) && prereqsMet(q) && q.lv <= cap;
    const openNeeds = (q) => active.get(q.id);
    const huntable = (q, i) => needKind(q.need[i]) === "hunt";

    function startActive(q) {
      const open = new Set();
      q.need.forEach((n, i) => {
        if (huntable(q, i)) open.add(i);
      });
      active.set(q.id, open);
    }

    let cur = opts.start && maps[opts.start] ? opts.start : null;
    const steps = [];
    let totalMoves = 0;

    const stepAt = (mapId, travel) => {
      const s = { map: mapId, travel, path: cur ? path(cur, mapId) : null, actions: [] };
      steps.push(s);
      return s;
    };

    // Do everything possible on the current map. Returns true if anything happened.
    function workHere(step) {
      let any = false;
      for (let changed = true; changed; ) {
        changed = false;
        // Turn in.
        for (const [id, open] of active) {
          const q = qById.get(id);
          if (open.size) continue;
          const ends = npcMaps(q.end);
          if (ends && !ends.includes(cur)) continue;
          active.delete(id);
          remaining.delete(id);
          done.add(id);
          step.actions.push({ t: "turnin", q: id });
          changed = any = true;
        }
        // Accept.
        for (const id of remaining) {
          const q = qById.get(id);
          if (!acceptable(q)) continue;
          const starts = npcMaps(q.npc);
          if (starts && !starts.includes(cur)) continue;
          startActive(q);
          step.actions.push({ t: "accept", q: id });
          changed = any = true;
        }
        // Hunt everything that can be hunted here for all active quests at once.
        const hunts = [];
        for (const [id, open] of active) {
          const q = qById.get(id);
          for (const i of [...open]) {
            const where = needMaps(q.need[i]);
            const here = where?.get(cur);
            if (!here) continue;
            open.delete(i);
            hunts.push({ q: id, need: q.need[i], mobs: here.mobs, gather: !!here.gather, objs: here.objs || null });
          }
        }
        if (hunts.length) {
          step.actions.push({ t: "hunt", list: hunts });
          changed = any = true;
        }
      }
      return any;
    }

    // Score every map where something can be done next.
    function nextMap() {
      const score = new Map(); // mapId -> {acts, penalty}
      const bump = (id, n = 1, pen = 0) => {
        const e = score.get(id) || { acts: 0, pen: 0 };
        e.acts += n;
        e.pen = Math.max(e.pen, pen);
        score.set(id, e);
      };
      // Monsters that a not-yet-accepted quest will need: hunting them now means re-killing later.
      const waitingNeeds = new Map(); // mapId -> nearest npc distance
      for (const id of remaining) {
        const q = qById.get(id);
        if (!acceptable(q)) continue;
        const starts = npcMaps(q.npc);
        if (!starts) continue;
        starts.forEach((m) => bump(m));
        q.need.forEach((n, i) => {
          if (!huntable(q, i)) return;
          for (const m of needMaps(n).keys()) waitingNeeds.set(m, true);
        });
      }
      for (const [id, open] of active) {
        const q = qById.get(id);
        if (!open.size) {
          const ends = npcMaps(q.end);
          if (ends) ends.forEach((m) => bump(m, 1.5));
          continue;
        }
        for (const i of open)
          for (const m of needMaps(q.need[i]).keys()) bump(m, 1, waitingNeeds.has(m) ? 6 : 0);
      }
      let best = null;
      for (const [m, e] of score) {
        const s = dist(cur, m) - 0.75 * Math.min(e.acts, 8) + e.pen;
        if (!best || s < best.s || (s === best.s && m < best.m)) best = { m, s };
      }
      return best?.m ?? null;
    }

    // Quests that need no map at all (no NPC known) are started right away.
    if (!cur) {
      // Start at the NPC of the lowest-level quest that can be started.
      const first = [...remaining]
        .map((id) => qById.get(id))
        .filter((q) => prereqsMet(q) && npcMaps(q.npc))
        .sort((a, b) => regionRank(a) - regionRank(b) || a.lv - b.lv || a.id.localeCompare(b.id))[0];
      cur = first ? npcMaps(first.npc)[0] : null;
      if (first && first.lv > cap) cap = first.lv;
    }
    // Quests without a known NPC map are accepted wherever you are.
    const accNoNpc = () => {
      for (const id of remaining) {
        const q = qById.get(id);
        if (acceptable(q) && !npcMaps(q.npc)) {
          startActive(q);
          steps[steps.length - 1]?.actions.push({ t: "accept", q: id });
        }
      }
    };

    let guard = 0;
    if (cur) {
      const first = stepAt(cur, 0);
      accNoNpc();
      workHere(first);
      while (remaining.size && guard++ < 5000) {
        accNoNpc();
        // Finish quests that have no known turn-in NPC and nothing left to do.
        for (const [id, open] of active) {
          const q = qById.get(id);
          if (!open.size && !npcMaps(q.end)) {
            active.delete(id);
            remaining.delete(id);
            done.add(id);
            steps[steps.length - 1].actions.push({ t: "turnin", q: id });
          }
        }
        const m = nextMap();
        if (!m) {
          // Nothing left at this level: level up to the next quest that becomes available.
          const next = [...remaining]
            .map((id) => qById.get(id))
            .filter((q) => !active.has(q.id) && prereqsMet(q) && q.lv > cap)
            .reduce((a, q) => Math.min(a, q.lv), Infinity);
          if (next === Infinity) break;
          cap = next + (opts.levelStep ?? 5);
          steps.push({ map: cur, travel: 0, path: null, actions: [{ t: "level", lv: cap }] });
          workHere(steps[steps.length - 1]);
          continue;
        }
        const travel = dist(cur, m);
        totalMoves += travel;
        const prevCur = cur;
        cur = m;
        const s = { map: m, travel, path: path(prevCur, m), actions: [] };
        steps.push(s);
        if (!workHere(s)) steps.pop(); // nothing happened; avoid empty loops
      }
    }
    for (const id of remaining) skipped.push({ id, why: active.has(id) ? "objective has no known source" : "blocked" });

    // Merge consecutive steps on the same map.
    const merged = [];
    for (const s of steps) {
      const last = merged[merged.length - 1];
      if (last && last.map === s.map) last.actions.push(...s.actions);
      else merged.push(s);
    }
    return { steps: merged, totalMoves, skipped, mapCount: merged.length };
  }

  // Everything you need for a set of quests.
  function requirements(selectedIds) {
    const items = new Map();
    const kills = new Map();
    for (const id of selectedIds) {
      const q = qById.get(id);
      if (!q) continue;
      for (const n of q.need) {
        if (n.k === "item") {
          const e = items.get(n.id) || { id: n.id, name: n.nm, total: 0, quests: [], kind: needKind(n) };
          e.total += n.c;
          e.quests.push(id);
          items.set(n.id, e);
        } else {
          const e = kills.get(n.id) || { id: n.id, name: mobs[n.id]?.name || n.nm, max: 0, sum: 0, quests: [] };
          e.max = Math.max(e.max, n.c);
          e.sum += n.c;
          e.quests.push(id);
          kills.set(n.id, e);
        }
      }
    }
    const best = (n) =>
      [...(needMaps(n)?.entries() || [])]
        .slice(0, 3)
        .map(([map, e]) => ({ map, mobs: e.mobs }));
    for (const e of items.values()) {
      e.sources = mobSources(e.id).slice(0, 4);
      e.gather = gatherOf({ k: "item", id: e.id });
      e.maps = best({ k: "item", id: e.id });
    }
    for (const e of kills.values()) e.maps = best({ k: "mob", id: e.id });
    return {
      items: [...items.values()].sort((a, b) => a.name.localeCompare(b.name)),
      kills: [...kills.values()].sort((a, b) => (mobs[a.id]?.level || 0) - (mobs[b.id]?.level || 0)),
    };
  }

  return { plan, requirements, dist, path, needKind, needMaps, gatherOf, mobSources, qById };
}
