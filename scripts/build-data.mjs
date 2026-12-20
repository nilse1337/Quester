#!/usr/bin/env node
// Builds data/quester.json from meowdb (quests, NPCs, maps, monsters, drops),
// damagecheck.it (confirmed drop rates) and maplestory.io (NPC image ids).
//
// Usage: node scripts/build-data.mjs [--out data/quester.json] [--quick]
//   --quick  skips the per-monster drop pages (useful while developing)

import { writeFile, readFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

const args = process.argv.slice(2);
const OUT = args.includes("--out") ? args[args.indexOf("--out") + 1] : "data/quester.json";
const QUICK = args.includes("--quick");

const MEOW = "https://meowdb.com";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchText(url, { tries = 4, accept = "text/html" } = {}) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: accept } });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      return await res.text();
    } catch (e) {
      lastErr = e;
      await sleep(1000 * 2 ** i);
    }
  }
  throw new Error(`GET ${url} failed: ${lastErr?.message}`);
}
const fetchJson = async (url) => JSON.parse(await fetchText(url, { accept: "application/json" }));

// Next.js app-router pages ship their data as self.__next_f.push([1,"..."]) chunks.
function rscPayload(html) {
  const re = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g;
  let out = "";
  for (const m of html.matchAll(re)) out += JSON.parse(`"${m[1]}"`);
  return out;
}
// Returns the JSON value that directly follows `"key":` (first occurrence after `from`).
function jsonAfter(text, key, from = 0) {
  const needle = `"${key}":`;
  const i = text.indexOf(needle, from);
  if (i < 0) return undefined;
  return parseJsonAt(text, i + needle.length);
}
function parseJsonAt(text, start) {
  const open = text[start];
  const close = open === "[" ? "]" : open === "{" ? "}" : null;
  if (!close) throw new Error(`expected [ or { at ${start}`);
  let depth = 0, inStr = false;
  for (let j = start; j < text.length; j++) {
    const c = text[j];
    if (inStr) {
      if (c === "\\") j++;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === "[" || c === "{") depth++;
    else if (c === "]" || c === "}") {
      if (--depth === 0) return JSON.parse(text.slice(start, j + 1));
    }
  }
  throw new Error("unterminated JSON");
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    })
  );
  return out;
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const REGION_NAMES = {
  MapleIsland: "Maple Island",
  VictoriaIsland: "Victoria Island",
  Ossyria: "Ossyria",
  Event: "Event",
  Other: "Other",
};

async function main() {
  const log = (...a) => console.error("[build]", ...a);

  // ---- quests --------------------------------------------------------------
  log("quests");
  const qHtml = await fetchText(`${MEOW}/msclassic/quest-tracker/all`);
  const qText = rscPayload(qHtml);
  const rawQuests = jsonAfter(qText, "quests");
  const startNpcIds = jsonAfter(qText, "startNpcIds") || {};
  const buildId = (qHtml.match(/<!--([A-Za-z0-9_-]{10,})-->/) || [])[1] || null;
  if (!Array.isArray(rawQuests) || rawQuests.length < 50) throw new Error("quest list looks wrong");

  // ---- npcs ----------------------------------------------------------------
  log("npcs");
  const rawNpcs = jsonAfter(rscPayload(await fetchText(`${MEOW}/msclassic/npcs`)), "npcs");

  // ---- maps + spawns -------------------------------------------------------
  log("maps");
  const rawMaps = await fetchJson(`${MEOW}/_data/maps.json`);
  const spawnData = await fetchJson(`${MEOW}/_data/maps/mob-spawns.json`);

  // ---- monsters + drops ----------------------------------------------------
  log("monsters");
  const rawMobs = jsonAfter(rscPayload(await fetchText(`${MEOW}/msclassic/monsters`)), "monsters");
  const mobs = {};
  for (const m of rawMobs) mobs[m.id] = { name: m.display || m.name, level: m.level };
  for (const [id, m] of Object.entries(spawnData.mobs || {}))
    mobs[id] ||= { name: m.name, level: m.level };

  const drops = {}; // gmsItemId -> { mobId -> probability (0..1) }
  const addDrop = (item, mob, p) => {
    const d = (drops[item] ||= {});
    d[mob] = Math.max(d[mob] || 0, p);
  };
  if (!QUICK) {
    const ids = Object.keys(mobs);
    let done = 0;
    await pool(ids, 4, async (id) => {
      try {
        const t = rscPayload(await fetchText(`${MEOW}/msclassic/monsters/${id}`));
        const i = t.indexOf('"reference":{');
        if (i >= 0) {
          const ref = parseJsonAt(t, i + '"reference":'.length);
          for (const r of ref.rows || []) addDrop(String(r.iconKey ?? r.sourceItemId), id, r.probability || 0);
        }
      } catch (e) {
        log(`monster ${id}: ${e.message}`);
      }
      if (++done % 25 === 0) log(`  ${done}/${ids.length}`);
      await sleep(150);
    });
  }
  // Confirmed in-game drop rates collected by damagecheck.it.
  try {
    const dc = await fetchJson("https://damagecheck.it/drops.json");
    for (const [mob, rows] of Object.entries(dc.m || {}))
      for (const r of rows) addDrop(String(r[1]), mob, (r[4] || 0) / 100);
  } catch (e) {
    log(`damagecheck drops skipped: ${e.message}`);
  }

  // ---- maps (compact) ------------------------------------------------------
  const maps = {};
  for (const m of rawMaps) {
    maps[m.id] = {
      n: m.name.trim(),
      s: m.streetName,
      r: m.region,
      t: m.isTown ? 1 : 0,
      a: [...new Set((m.connectedMaps || []).map((c) => c.mapId))],
      m: [],
    };
    // Minimap placement (world size and centre) so NPCs and portals can be drawn on the picture.
    if (m.minimapWidth && m.minimapHeight)
      maps[m.id].mm = [m.minimapWidth, m.minimapHeight, m.miniMapCenterX || 0, m.miniMapCenterY || 0];
    // Every NPC standing on the map, with its position: [name, x, y]
    if (m.npcs?.length) maps[m.id].np = m.npcs.map((n) => [String(n.name).trim(), n.x, n.y]);
    // Portals to other maps: [x, y, toMapId]
    const seenP = new Set();
    const ps = (m.portals || []).filter((p) => p.toMapId && p.toMapId !== m.id && !seenP.has(p.toMapId) && seenP.add(p.toMapId));
    if (ps.length) maps[m.id].p = ps.map((p) => [p.x, p.y, p.toMapId]);
  }
  for (const sm of spawnData.maps || []) {
    if (!maps[sm.id]) maps[sm.id] = { n: sm.name, s: sm.street, r: sm.region, t: 0, a: [], m: [] };
    maps[sm.id].m = sm.spawns; // [[mobId, count]]
  }
  for (const m of rawMaps)
    if (!maps[m.id].m.length && m.monsters?.length)
      maps[m.id].m = m.monsters.map((x) => [Number(x.id), x.count]);

  // ---- npcs (compact) + images from maplestory.io ---------------------------
  log("maplestory.io npc ids");
  let gmsNpcs = [];
  try {
    gmsNpcs = await fetchJson("https://maplestory.io/api/GMS/83/npc");
  } catch (e) {
    log(`maplestory.io npc list skipped: ${e.message}`);
  }
  const byName = new Map();
  for (const n of gmsNpcs) {
    if (!n?.name) continue;
    const k = n.name.trim().toLowerCase();
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k).push(n.id);
  }
  const npcs = {};
  const questNpcNames = new Set(rawQuests.flatMap((q) => [q.npc, q.completeNpc].filter(Boolean)));
  await pool(
    rawNpcs.filter((n) => questNpcNames.has(n.name) || n.quests?.length || n.turnInQuests?.length),
    4,
    async (n) => {
      const mapIds = (n.maps || []).map((m) => m.mapId).filter((id) => maps[id]);
      let gms = null;
      const cands = (byName.get(n.name.trim().toLowerCase()) || []).filter((id) => id < 9000000);
      const all = byName.get(n.name.trim().toLowerCase()) || [];
      if (cands.length === 1) gms = cands[0];
      else if (cands.length > 1) {
        // Prefer the candidate whose map name matches one of meowdb's maps for this NPC.
        const want = new Set((n.maps || []).map((m) => m.mapName?.trim().toLowerCase()));
        for (const id of cands) {
          try {
            const d = await fetchJson(`https://maplestory.io/api/GMS/83/npc/${id}`);
            if ((d.foundAt || []).some((f) => want.has(f.name?.trim().toLowerCase()))) {
              gms = id;
              break;
            }
          } catch {}
        }
        gms ??= cands[0];
      } else if (all.length) gms = all[0];
      npcs[n.name] = {
        id: n.id,
        maps: mapIds,
        img: gms ? `https://maplestory.io/api/GMS/83/npc/${gms}/icon` : `${MEOW}/msclassic/npcs/${slug(n.name)}.webp`,
        alt: `${MEOW}/msclassic/npcs/${slug(n.name)}.webp`,
      };
    }
  );

  // ---- quests (compact) ----------------------------------------------------
  const items = {};
  const quests = rawQuests.map((q) => {
    const need = [];
    for (const n of q.need || []) {
      if (n.mobId != null) need.push({ k: "mob", id: String(n.mobId), c: n.count, nm: n.name.replace(/^Defeat\s+/i, "") });
      else if (n.itemId != null) {
        const id = String(n.itemId);
        items[id] = n.name;
        need.push({ k: "item", id, c: n.count, nm: n.name, take: n.takenCount ? 1 : 0 });
      }
    }
    for (const it of [...(q.get || []), ...(q.acceptItems || [])]) items[String(it.itemId)] ||= it.name;
    const npcName = q.npc;
    const npcRec = npcs[npcName];
    const region = npcRec?.maps?.[0] ? maps[npcRec.maps[0]]?.r : null;
    const flags = [];
    if (q.isDaily) flags.push("daily");
    if (q.isWeekly) flags.push("weekly");
    if (q.isRepeatable) flags.push("repeatable");
    if (q.area === 99 || q.area === 100 || /^\[event\]/i.test(q.name) || q.endDate) flags.push("event");
    if (q.citizenshipReq) flags.push("citizen");
    return {
      id: q.id,
      name: q.name.trim(),
      chain: q.parent && q.parent !== q.name ? q.parent.trim() : null,
      npc: npcName,
      end: q.completeNpc || npcName,
      lv: q.levelMin || 0,
      region: region || "Other",
      exp: q.exp || 0,
      meso: q.mesos || 0,
      fame: q.fame || 0,
      jobs: q.jobReq || [],
      pre: q.requiresAll || (q.requires ? [q.requires] : []),
      need,
      give: (q.acceptItems || []).map((i) => String(i.itemId)),
      get: (q.get || []).map((i) => [String(i.itemId), i.count]),
      flags,
      desc: (q.description || "").split("\n")[0].slice(0, 240),
    };
  });

  // ---- item icons ------------------------------------------------------------
  // Classic World item ids differ from GMS ids (4000008 is Pig's Head in Classic but
  // Charm of the Undead in GMS), so match items to maplestory.io by name instead.
  // Items with no GMS match have no entry and show MeowDB's own icon in the browser.
  log("maplestory.io item names");
  const icons = {};
  try {
    const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const byName = {};
    for (const it of await fetchJson("https://maplestory.io/api/GMS/83/item?count=100000")) (byName[norm(it.name)] ||= []).push(it.id);
    for (const [id, name] of Object.entries(items)) {
      // Same item type (first digit: equip/use/setup/etc) and the closest id wins, so "Leaf"
      // the etc item does not get the icon of a face accessory that is also called "Leaf".
      const pick = (byName[norm(name)] || [])
        .filter((g) => String(g)[0] === id[0])
        .sort((a, b) => Math.abs(a - id) - Math.abs(b - id))[0];
      if (pick) icons[id] = String(pick);
    }
  } catch (e) {
    log(`maplestory.io item list skipped: ${e.message}`);
  }

  // Only keep drop info for items quests need.
  const needItems = new Set(quests.flatMap((q) => q.need.filter((n) => n.k === "item").map((n) => n.id)));
  const itemDrops = {};
  for (const id of needItems) if (drops[id]) itemDrops[id] = drops[id];

  const data = {
    updated: new Date().toISOString(),
    source: { meowdbBuild: buildId },
    regions: REGION_NAMES,
    quests,
    npcs,
    maps,
    mobs,
    items,
    icons,
    drops: itemDrops,
  };

  // Keep the old timestamp when nothing changed, so the daily job only commits real changes.
  try {
    const prev = JSON.parse(await readFile(OUT, "utf8"));
    const strip = (d) => JSON.stringify({ ...d, updated: null, source: null });
    if (strip(prev) === strip(data)) {
      log("no data changes");
      return;
    }
  } catch {}
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(data));
  log(`wrote ${OUT}: ${quests.length} quests, ${Object.keys(npcs).length} npcs, ${Object.keys(maps).length} maps, ${Object.keys(itemDrops).length}/${needItems.size} quest items with drops`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
