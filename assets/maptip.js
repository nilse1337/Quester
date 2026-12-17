// Map hover card: map picture, the way there from the nearest town, and the NPCs
// you pass on the way (landmarks), the NPCs and monsters on the map itself.

// Towns used as starting points for directions, in the order a new character meets them.
const HUBS = [
  "Mushroom Town", "Amherst", "Southperry", "Lith Harbor", "Henesys", "Ellinia", "Kerning City", "Perion",
  "Sleepywood", "Nautilus Harbor", "Florina Beach", "Orbis", "El Nath", "Ludibrium", "Omega Sector",
  "Korean Folk Town", "Aquarium", "Leafre", "Mu Lung", "Herb Town", "Ariant", "Magatia",
];

export function initMapTip(ctx) {
  const { data, P, esc, npcImg, mobIcon, minimap, regionName, $ } = ctx;

  // town map ids: the lowest id that carries the town's exact name
  const hubs = [];
  for (const name of HUBS) {
    const id = Object.keys(data.maps)
      .filter((k) => data.maps[k].n === name && data.maps[k].t)
      .sort()[0];
    if (id) hubs.push(id);
  }
  const hubSet = new Set(hubs);

  const npcsByMap = new Map();
  for (const [name, n] of Object.entries(data.npcs))
    for (const m of n.maps || []) {
      if (!npcsByMap.has(m)) npcsByMap.set(m, []);
      npcsByMap.get(m).push(name);
    }

  // Shortest way from any town to this map: {town, path:[ids]} or null.
  const routeCache = new Map();
  function townRoute(id) {
    if (routeCache.has(id)) return routeCache.get(id);
    let best = null;
    if (hubSet.has(id)) best = { town: id, path: [id] };
    else
      for (const h of hubs) {
        const p = P.path(h, id);
        if (p && (!best || p.length < best.path.length)) best = { town: h, path: p };
      }
    routeCache.set(id, best);
    return best;
  }

  const npcFace = (n) => `<span class="face" title="${esc(n)}">${npcImg(n, "npcmini")}<small>${esc(n)}</small></span>`;

  // Directions as a vertical list; maps with NPCs show them as landmarks.
  function routeBox(id, { max = 12, links = false } = {}) {
    const r = townRoute(id);
    if (!r) return `<div class="muted small">No walking route known from a town (boat, taxi or event map).</div>`;
    if (r.path.length === 1) return `<div class="muted small">This is a town.</div>`;
    let p = r.path.map((m, i) => ({ m, i }));
    if (p.length > max) p = [...p.slice(0, Math.ceil(max / 2)), null, ...p.slice(-Math.floor(max / 2))];
    const name = (m) => (links ? ctx.mapLink(m) : esc(data.maps[m]?.n || m));
    return `<div class="small muted">${r.path.length - 1} map${r.path.length > 2 ? "s" : ""} from ${esc(data.maps[r.town].n)}</div>
      <ol class="troute">${p
        .map((s) => {
          if (!s) return `<li class="gap">⋮</li>`;
          const npcs = (npcsByMap.get(s.m) || []).slice(0, 4);
          const cls = s.i === 0 ? "town" : s.i === r.path.length - 1 ? "dest" : "";
          return `<li class="${cls}"><span>${name(s.m)}</span>${npcs.length ? `<span class="lm">${npcs.map(npcFace).join("")}</span>` : ""}</li>`;
        })
        .join("")}</ol>`;
  }

  const mobsOn = (id) => (data.maps[id]?.m || []).map(([mob]) => String(mob)).filter((m, i, a) => a.indexOf(m) === i);

  function card(id) {
    const m = data.maps[id];
    const npcs = npcsByMap.get(id) || [];
    const mobs = mobsOn(id);
    return `<div class="mt-head"><b>${esc(m.n)}</b><span class="muted small">${esc(m.s || "")} · ${esc(regionName(m.r))}</span></div>
      <div class="mt-body">
        <div class="mt-img"><img alt="" src="${minimap(id)}" onerror="${ctx.mapImgErr(id, "this.parentNode.classList.add('none');this.remove()")}"></div>
        <div class="mt-route">${routeBox(id)}</div>
      </div>
      ${npcs.length ? `<div class="mt-row"><span class="k">NPCs here</span>${npcs.slice(0, 8).map(npcFace).join("")}</div>` : ""}
      ${mobs.length ? `<div class="mt-row"><span class="k">Monsters</span>${mobs.map((x) => `<span class="pill">${mobIcon(x)}${esc(data.mobs[x]?.name || x)} <small>Lv ${data.mobs[x]?.level ?? "?"}</small></span>`).join("")}</div>` : ""}
      <div class="mt-foot muted small">Click for quests on this map</div>`;
  }

  // ---- hover handling ----
  const tip = $("#maptip");
  const canPop = typeof tip.showPopover === "function";
  if (canPop) tip.setAttribute("popover", "manual");
  let cur = null, timer = null, mx = 0, my = 0;

  function place() {
    const pad = 14, w = tip.offsetWidth, h = tip.offsetHeight;
    let x = mx + pad, y = my + pad;
    if (x + w > innerWidth - 8) x = Math.max(8, mx - w - pad);
    if (y + h > innerHeight - 8) y = Math.max(8, innerHeight - h - 8);
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  }
  function open(id) {
    tip.innerHTML = card(id);
    tip.hidden = false;
    if (canPop) {
      // re-open so it sits above an open dialog
      if (tip.matches(":popover-open")) tip.hidePopover();
      tip.showPopover();
    }
    place();
    tip.querySelectorAll("img").forEach((img) => img.addEventListener("load", place, { once: true }));
  }
  function close() {
    clearTimeout(timer);
    cur = null;
    tip.hidden = true;
    if (canPop && tip.matches(":popover-open")) tip.hidePopover();
  }
  document.addEventListener("mouseover", (e) => {
    const a = e.target.closest?.("[data-map]");
    const id = a?.dataset.map;
    if (id === cur) return;
    clearTimeout(timer);
    if (!id || !data.maps[id]) return close();
    cur = id;
    timer = setTimeout(() => open(id), 180);
  });
  document.addEventListener("mousemove", (e) => {
    mx = e.clientX;
    my = e.clientY;
    if (!tip.hidden && cur) place();
  });
  document.addEventListener("scroll", close, { passive: true });
  document.addEventListener("click", (e) => {
    if (e.target.closest?.("[data-map]")) close();
  });

  Object.assign(ctx, { townRoute, routeBox, npcsByMap, mobsOn, npcFace });
}
