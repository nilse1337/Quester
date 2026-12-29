// Map hover card: map picture, the way there from the nearest town, and the NPCs
// you pass on the way (landmarks), the NPCs and monsters on the map itself.

// Towns used as starting points for directions, in the order a new character meets them.
const HUBS = [
  "Mushroom Town", "Amherst", "Southperry", "Lith Harbor", "Henesys", "Ellinia", "Kerning City", "Perion",
  "Sleepywood", "Nautilus Harbor", "Florina Beach", "Orbis", "El Nath", "Ludibrium", "Omega Sector",
  "Korean Folk Town", "Aquarium", "Leafre", "Mu Lung", "Herb Town", "Ariant", "Magatia",
];

export function initMapTip(ctx) {
  const { data, P, esc, npcImg, npcLink, thing, mobIcon, minimap, regionName, $ } = ctx;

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

  const npcFace = (n) => npcLink(n, `${npcImg(n, "npcmini")}<small>${esc(n)}</small>`, "face");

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

  function card(id, hl, from) {
    const m = data.maps[id];
    const npcs = npcsByMap.get(id) || [];
    const mobs = mobsOn(id);
    return `<div class="mt-head"><b>${esc(m.n)}</b><span class="muted small">${esc(m.s || "")} · ${esc(regionName(m.r))}</span></div>
      <div class="mt-map" title="Open the map" data-zoomin>${ctx.mapView(id, { fit: { w: 560, h: 230, minH: 190 }, min: 1, max: 4, hl, from })}</div>
      <div class="mt-body">
        <div class="mt-route">${routeBox(id)}</div>
        <div>
          ${npcs.length ? `<div class="mt-row"><span class="k">NPCs</span>${npcs.slice(0, 8).map(npcFace).join("")}</div>` : ""}
          ${mobs.length ? `<div class="mt-row"><span class="k">Monsters</span>${mobs.map((x) => thing("mob", x, `${mobIcon(x)}${esc(data.mobs[x]?.name || x)} <small>Lv ${data.mobs[x]?.level ?? "?"}</small>`, "pill")).join("")}</div>` : ""}
        </div>
      </div>
      <div class="mt-foot muted small">Scroll the map to look around · click it for the whole map</div>`;
  }

  // ---- hover handling ----
  // The card stays open while the mouse is on the link or on the card itself, so the
  // map can be scrolled and its portals clicked.
  const tip = $("#maptip");
  const canPop = typeof tip.showPopover === "function";
  if (canPop) tip.setAttribute("popover", "manual");
  let cur = null, anchor = null, openT = null, closeT = null;

  function place() {
    if (!anchor) return;
    const r = anchor.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    let x = Math.min(Math.max(8, r.left), innerWidth - w - 8);
    let y = r.bottom + 6;
    if (y + h > innerHeight - 8) y = r.top - h - 6;
    if (y < 8) y = Math.max(8, innerHeight - h - 8);
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  }
  function open(a) {
    const id = a.dataset.map;
    anchor = a;
    tip.innerHTML = card(id, (a.dataset.hl || "").split("|").filter(Boolean), a.dataset.from || null);
    tip.dataset.tmap = id;
    tip.dataset.thl = a.dataset.hl || "";
    tip.dataset.tfrom = a.dataset.from || "";
    tip.hidden = false;
    if (canPop) {
      // re-open so it sits above an open dialog
      if (tip.matches(":popover-open")) tip.hidePopover();
      tip.showPopover();
    }
    place();
  }
  tip.addEventListener("mvready", () => {
    place();
    const t = tip.querySelector(".mk.npc.hl") || tip.querySelector(".mk.portal.hl");
    const box = tip.querySelector(".mt-map");
    if (t && box) {
      const b = box.getBoundingClientRect(), r = t.getBoundingClientRect();
      box.scrollLeft += r.left - b.left - b.width / 2;
      box.scrollTop += r.top - b.top - b.height / 2;
    }
  });
  function close() {
    clearTimeout(openT);
    clearTimeout(closeT);
    cur = anchor = null;
    tip.hidden = true;
    if (canPop && tip.matches(":popover-open")) tip.hidePopover();
  }
  document.addEventListener("mouseover", (e) => {
    if (tip.contains(e.target)) return clearTimeout(closeT); // on the card: keep it
    const a = e.target.closest?.("[data-map]");
    if (a?.hasAttribute("data-notip")) return;
    const id = a?.dataset.map;
    if (id && id === cur && a === anchor) return clearTimeout(closeT);
    clearTimeout(openT);
    if (!id || !data.maps[id]) {
      if (cur) {
        clearTimeout(closeT);
        closeT = setTimeout(close, 300);
      }
      return;
    }
    clearTimeout(closeT);
    openT = setTimeout(() => {
      cur = id;
      open(a);
    }, cur ? 120 : 220);
  });
  window.addEventListener("scroll", () => !tip.hidden && close(), { passive: true });
  window.addEventListener("hashchange", close);
  // clicking the card's map opens the map window for the same map
  tip.addEventListener("click", (e) => {
    if (e.target.closest("[data-portal]")) return close(); // viewer opens via the global handler
    if (e.target.closest("[data-zoomin]")) {
      const { tmap: map, thl: hl, tfrom: from } = tip.dataset;
      close();
      ctx.openViewer(map, { hl: hl.split("|").filter(Boolean), from: from || null });
    }
  });
  document.addEventListener("click", (e) => {
    if (!tip.contains(e.target) && e.target.closest?.("[data-map]")) close();
    if (tip.contains(e.target) && e.target.closest("[data-mob], [data-npc]")) close();
  });

  Object.assign(ctx, { townRoute, routeBox, npcsByMap, mobsOn, npcFace });
}
