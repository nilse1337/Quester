// "Where am I?": enter your current map and see which monsters here are wanted by
// quests, plus quests you can take and finish without coming back.

export function initHere(ctx) {
  const { data, P, state, selected, save, setSel, esc, $, npcImg, npcLink, thing, mobIcon, itemIcon, mapLink, minimap, regionName, isEvent, isRepeat, questTags } = ctx;

  // Unique labels for the map picker ("Name · Street"), id added for true duplicates.
  const label = new Map(), byLabel = new Map();
  const ids = Object.keys(data.maps).sort((a, b) => data.maps[a].n.localeCompare(data.maps[b].n) || a.localeCompare(b));
  for (const id of ids) {
    const m = data.maps[id];
    let l = m.s && m.s !== m.n ? `${m.n} · ${m.s}` : m.n;
    if (byLabel.has(l)) l = `${l} (${Number(id)})`;
    label.set(id, l);
    byLabel.set(l, id);
  }
  $("#mapList").innerHTML = ids.map((id) => `<option value="${esc(label.get(id))}">`).join("");

  const input = $("#hereInput");
  const resolve = (v) => {
    v = v.trim();
    if (byLabel.has(v)) return byLabel.get(v);
    const lv = v.toLowerCase();
    const exact = ids.filter((id) => data.maps[id].n.toLowerCase() === lv);
    return exact.length === 1 ? exact[0] : null;
  };
  input.addEventListener("change", () => {
    const id = resolve(input.value);
    if (id) location.hash = `#here/${id}`;
  });
  input.addEventListener("input", () => {
    const id = byLabel.get(input.value); // picked from the list
    if (id) location.hash = `#here/${id}`;
  });
  const chip = (el, key) => {
    el.classList.toggle("on", !!state[key]);
    el.addEventListener("click", () => {
      state[key] = !state[key];
      el.classList.toggle("on", state[key]);
      save();
      render();
    });
  };
  chip($("#hereFit"), "hereFit");
  chip($("#hereRepeat"), "hereRepeat");

  // nearest map of an NPC to `from`
  const npcNear = (name, from) => {
    const ms = data.npcs[name]?.maps || [];
    let best = null;
    for (const m of ms) {
      const d = P.dist(from, m);
      if (!best || d < best.d) best = { m, d };
    }
    return best;
  };
  const away = (d) => (d == null ? "" : d === 0 ? `<b class="good">on this map</b>` : d >= 40 ? `<span class="far">far away</span>` : `${d} map${d > 1 ? "s" : ""} away`);

  function analyse(id) {
    const mobs = (data.maps[id]?.m || []).map(([mob, n]) => [String(mob), n]);
    const mobQuests = new Map(mobs.map(([m]) => [m, []])); // mob -> [{q, need}]
    const full = [], part = [], talk = [];
    for (const q of data.quests) {
      if (ctx.done.has(q.id)) continue;
      if (!state.hereRepeat && (isEvent(q) || isRepeat(q))) continue;
      if (state.hereFit && q.lv > state.level) continue;
      const hereNeeds = [];
      let huntOk = 0;
      q.need.forEach((n) => {
        const w = P.needMaps(n)?.get(id);
        if (w) {
          hereNeeds.push(n);
          for (const mob of w.mobs) mobQuests.get(mob)?.push({ q, need: n });
        }
        if (w) huntOk++;
      });
      const start = q.npc ? npcNear(q.npc, id) : null;
      const end = q.end ? npcNear(q.end, id) : null;
      const e = { q, hereNeeds, start, end, cost: (start?.d ?? 0) + (end?.d ?? 0) };
      if (q.need.length && huntOk === q.need.length) full.push(e);
      else if (hereNeeds.length) part.push(e);
      else if (start?.d === 0) talk.push(e);
    }
    const order = (a, b) => (selected.has(b.q.id) ? 1 : 0) - (selected.has(a.q.id) ? 1 : 0) || a.cost - b.cost || b.q.lv - a.q.lv;
    full.sort(order);
    part.sort((a, b) => b.hereNeeds.length / b.q.need.length - a.hereNeeds.length / a.q.need.length || order(a, b));
    talk.sort(order);
    return { mobs, mobQuests, full, part, talk };
  }

  function suggestion(e, here) {
    const { q } = e;
    const on = selected.has(q.id);
    const needs = q.need
      .map((n) => {
        const isHere = e.hereNeeds.includes(n);
        return thing(n.k, n.id, `${n.k === "item" ? itemIcon(n.id) : mobIcon(n.id)}${n.c}× ${esc(n.nm)}`, `pill ${isHere ? "here" : "dim"}`, isHere ? "Can be done on this map" : "Not on this map");
      })
      .join("");
    const who = (label, name, near) =>
      name ? `<span class="who">${npcImg(name, "npcmini")}<span><b>${label}</b> ${npcLink(name)}<br><span class="muted small">${near ? `${mapLink(near.m)} · ${away(near.d)}` : "anywhere"}</span></span></span>` : "";
    return `<div class="sug ${on ? "on" : ""}">
      <div class="sug-top"><a class="qref" data-info="${q.id}">${esc(q.name)}</a> <span class="lv ${q.lv > state.level ? "over" : ""}">Lv ${q.lv}</span>${questTags(q)}
        <button class="btn small ${on ? "" : "primary"}" data-sel="${q.id}">${on ? "✓ Selected" : "+ Add"}</button></div>
      <div class="sug-needs">${needs || `<span class="muted small">Talk only</span>`}</div>
      <div class="sug-npcs">${who("Accept", q.npc, e.start)}${q.end && q.end !== q.npc ? who("Turn in", q.end, e.end) : e.end ? `<span class="muted small">Turn in to the same NPC</span>` : ""}</div>
    </div>`;
  }

  let curId = null;
  function render() {
    const id = curId;
    const out = $("#hereOut");
    if (!id || !data.maps[id]) {
      out.innerHTML = `<div class="empty panel">Pick a map to start. Tip: click any map name on the Route page to open it here.</div>`;
      return;
    }
    const m = data.maps[id];
    const a = analyse(id);
    const npcs = ctx.npcsByMap.get(id) || [];
    const mobRows = a.mobs.length
      ? a.mobs
          .map(([mob, n]) => {
            const qs = a.mobQuests.get(mob) || [];
            const uniq = [...new Map(qs.map((x) => [x.q.id, x])).values()];
            const sel = uniq.filter((x) => selected.has(x.q.id));
            return `<tr><td>${thing("mob", mob, `${mobIcon(mob)}<b>${esc(data.mobs[mob]?.name || mob)}</b>`)} <span class="muted">Lv ${data.mobs[mob]?.level ?? "?"}</span><div class="src">${n} on the map</div></td>
              <td class="n">${uniq.length}</td>
              <td class="src">${
                uniq.length
                  ? uniq
                      .slice(0, 8)
                      .map((x) => `<a class="qref ${selected.has(x.q.id) ? "selq" : ""}" data-info="${x.q.id}">${esc(x.q.name)}</a> <span class="muted">(${x.need.k === "mob" ? `kill ${x.need.c}` : `${x.need.c}× ${esc(x.need.nm)}`})</span>`)
                      .join("<br>") + (uniq.length > 8 ? `<br>+${uniq.length - 8} more` : "")
                  : "No quest needs this monster"
              }${sel.length ? `<div class="good small">${sel.length} of your selected quests</div>` : ""}</td></tr>`;
          })
          .join("")
      : `<tr><td class="muted">No monsters on this map.</td></tr>`;
    const section = (title, sub, list, addAll) =>
      `<div class="panel card here-sec"><h3>${title} <span class="muted small">${list.length}</span>${addAll && list.some((e) => !selected.has(e.q.id)) ? `<button class="btn small" data-addall="${addAll}">+ Add all</button>` : ""}</h3>
        <div class="note">${sub}</div>
        ${list.length ? `<div class="sugs">${list.slice(0, 40).map((e) => suggestion(e, id)).join("")}</div>` : `<div class="muted small">Nothing here${state.hereFit ? " at your level" : ""}.</div>`}</div>`;

    out.innerHTML = `
      <div class="here-top">
        <div class="panel card here-map">
          <div class="mt-head"><b>${esc(m.n)}</b><span class="muted small">${esc(m.s || "")} · ${esc(regionName(m.r))}</span></div>
          <div class="here-img" ${ctx.mapAttrs(id)} data-notip title="Open the map">${ctx.mapView(id, { fit: { w: 560, h: 300, minH: 220 }, min: 1, max: 4 })}</div>
          ${npcs.length ? `<div class="mt-row"><span class="k">NPCs here</span>${npcs.map(ctx.npcFace).join("")}</div>` : ""}
        </div>
        <div class="panel card here-route"><h3>🧭 How to get here</h3>${ctx.routeBox(id, { max: 16, links: true })}</div>
      </div>
      <div class="panel card here-mobs" data-c="kills"><h3>⚔️ Monsters on this map</h3>
        <div class="note">Which quests want each monster (as kills or as drops). Take those quests before you start hunting, so you only clear this map once.</div>
        <table class="tbl">${a.mobs.length ? `<tr><th>Monster</th><th style="text-align:right">Quests</th><th>Quests that need it</th></tr>` : ""}${mobRows}</table></div>
      ${section("✅ Finish here", "Everything these quests ask for can be hunted on this map. Accept them, hunt once, turn in.", a.full, "full")}
      ${section("➗ Partly here", "Some of what these quests need is on this map — grab it while you are here.", a.part, "part")}
      ${section("💬 Start here", "Quests from NPCs standing on this map.", a.talk, "talk")}`;
    lastLists = a;
  }

  let lastLists = null;
  $("#hereOut").addEventListener("click", (e) => {
    const s = e.target.closest("[data-sel]");
    if (s) {
      const id = s.dataset.sel;
      setSel([id], !selected.has(id));
      ctx.selectionChanged();
      return;
    }
    const all = e.target.closest("[data-addall]");
    if (all && lastLists) {
      setSel(lastLists[all.dataset.addall].map((x) => x.q.id), true);
      ctx.selectionChanged();
    }
  });

  function open(id) {
    if (id && data.maps[id]) {
      curId = id;
      state.hereMap = id;
      save();
    } else curId = state.hereMap || null;
    if (curId) input.value = label.get(curId) || "";
    render();
  }

  return { open, render };
}
