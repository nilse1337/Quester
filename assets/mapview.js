// Map pictures with NPCs and portals drawn on them, the map window, and the
// sizing logic shared by the hover card, the route and "Where am I?".
//
// The map window is the one of damagecheck.it (mapHtml in its src/droplist.js) with the same maps: data/maps.json
// (scripts/build-maps.mjs) and the pictures on damagecheck.it. Maps that site doesn't have, such as Ossyria, get the
// same window from Quester's own data: maps[].np / maps[].p are NPC and portal positions (world coordinates) and
// maps[].mm = [width, height, centreX, centreY] places them on the minimap picture.
import { JOBS } from "./inventory.js";
import { loadRates, mapRate } from "./maprates.js";

const DC_MAPS = "https://damagecheck.it/maps";
const DOTS = ["#f43f5e", "#38bdf8", "#facc15", "#4ade80", "#c084fc", "#fb923c", "#f1f5f9", "#2dd4bf"];

export function initMapView(ctx) {
  const { data, state, esc, fmt, $, minimap, mobIcon } = ctx;
  const { marks, maps: known } = ctx.dcMaps;
  let rates = null;

  const pct = (m, x, y) => [((x + m.mm[2]) / m.mm[0]) * 100, ((y + m.mm[3]) / m.mm[1]) * 100];
  const inside = ([, , x, y]) => x > -2 && x < 102 && y > -2 && y < 102;
  // The NPCs, connected maps and monsters of a map, in % of its picture.
  // npcs: [name, picture, x, y, width]; links: [map id, x, y]; mobs: [mob id, spawns, spots]
  const infoCache = new Map();
  function mapInfo(id) {
    if (infoCache.has(id)) return infoCache.get(id);
    const m = data.maps[id], k = known[id];
    const info = k
      ? {
          pic: k.pic === 0 ? minimap(id) : `${DC_MAPS}/${id}.webp`, sharp: k.pic !== 0, ar: k.ar,
          npcs: k.npcs.map(([npc, name, x, y, w]) => [questNpc(id, npc) || name, `${DC_MAPS}/npc/${npc}.webp`, x, y, w]),
          links: k.links.filter(([to]) => data.maps[to]), mobs: k.mobs,
        }
      : {
          pic: minimap(id), sharp: false, ar: m.mm && m.mm[0] / m.mm[1],
          npcs: (m.mm ? m.np || [] : []).map(([name, x, y]) => [name, data.npcs[name]?.img, ...pct(m, x, y), 0]).filter(inside),
          links: (m.mm ? m.p || [] : []).filter(([, , to], i, all) => data.maps[to] && all.findIndex((q) => q[2] === to) === i).map(([x, y, to]) => [to, ...pct(m, x, y)]),
          mobs: m.m.map(([mob, n]) => [String(mob), n, []]),
        };
    infoCache.set(id, info);
    return info;
  }
  // Quester's own name for an NPC: "Community Board (Henesys)" is just "Community Board" on damagecheck.it.
  const questNames = new Map(Object.entries(data.npcs).flatMap(([name, n]) => (n.maps || []).map((m) => [`${m}/${n.id}`, name])));
  const questNpc = (id, npc) => questNames.get(`${id}/${npc}`);

  // fit: {w, h} box in CSS px the picture should fit in, min/max scale of the minimap.
  // hl: NPC names to light up. from: map id whose portal is lit up ("you come in here").
  // small: use the light minimap, for lists with many maps.
  function mapView(id, { fit = { w: 520, h: 260 }, min = 1, max = 4, hl = [], from = null, small = false } = {}) {
    const m = data.maps[id];
    if (!m) return "";
    const info = mapInfo(id), sharp = info.sharp && !small;
    const at = (x, y) => `left:${x.toFixed(2)}%;top:${y.toFixed(2)}%`;
    const mks = info.npcs.map(([name, img, x, y]) => `<span class="mk npc ${hl.includes(name) ? "hl" : ""}" style="${at(x, y)}" title="${esc(name)}">${
      img ? `<img alt="" src="${esc(img)}" onerror="this.replaceWith(document.createElement('i'))">` : "<i></i>"
    }<b>${esc(name)}</b></span>`);
    for (const [to, x, y] of info.links)
      mks.push(`<span class="mk portal ${to === from ? "hl" : ""}" style="${at(x, y)}" data-map="${to}" data-portal title="To ${esc(data.maps[to].n)}"><i>🌀</i><b>${esc(data.maps[to].n)}</b></span>`);
    const f = esc(JSON.stringify(sharp ? { ...fit, min: 0, max: 1 } : { ...fit, min, max }));
    return `<span class="mv ${sharp ? "sharp" : ""}" data-fit="${f}"><img alt="" src="${sharp ? info.pic : minimap(id)}" onload="__mvFit(this)" onerror="this.closest('.mv').classList.add('none')">${mks.join("")}</span>`;
  }

  // Size the picture once it is loaded: as large as fits, within min..max times its size.
  window.__mvFit = (img) => {
    const mv = img.closest(".mv");
    const f = JSON.parse(mv.dataset.fit);
    const nw = img.naturalWidth, nh = img.naturalHeight;
    let s = Math.min(f.w / nw, f.h / nh);
    if (f.minH) s = Math.max(s, f.minH / nh);
    s = Math.max(f.min, Math.min(f.max, s));
    img.style.width = `${Math.round(nw * s)}px`;
    mv.classList.add("ready");
    mv.dispatchEvent(new CustomEvent("mvready", { bubbles: true }));
  };

  // ---- map window -----------------------------------------------------------
  const dlg = $("#mapDlg");
  let cur = null, spawns = true, names = true; // on until someone turns them off

  const markIcon = (id) => {
    const m = marks[id] || marks[id.slice(0, 6)];
    return m ? `<img alt="" src="${DC_MAPS}/mark/${m}.png">` : "📍";
  };
  // The maps next to this one: [side its portal is on, map id, portal x, y]. A map that only
  // leads here has no portal on this map and goes on the side across from its own.
  function near(id) {
    const side = (x, y) => (x < 25 ? "l" : x > 75 ? "r" : y < 50 ? "t" : "b");
    const out = mapInfo(id).links.map(([to, x, y]) => [side(x, y), to, x, y]);
    // damagecheck.it's maps only look among themselves, so they show the same neighbours as there
    for (const other of Object.keys(known[id] ? known : data.maps)) {
      const back = other !== id && mapInfo(other).links.find((q) => q[0] === id);
      if (back && !out.some((q) => q[1] === other)) out.push([side(100 - back[1], 100 - back[2]), other]);
    }
    return out.sort((a, b) => (a[2] ?? 999) - (b[2] ?? 999));
  }
  function nearCard([, to, x], i, arrow) {
    const lv = mapInfo(to).mobs.map(([mob]) => data.mobs[mob]?.level).filter(Boolean), lo = Math.min(...lv), hi = Math.max(...lv);
    const sub = [lv.length ? `Lv ${lo === hi ? lo : `${lo}–${hi}`}` : "", x == null ? "only leads here" : ""].filter(Boolean).join(" · ");
    const pic = known[to] ? `${DC_MAPS}/small/${to}.webp` : minimap(to);
    return `<a class="near" data-go="${to}" href="#here/${to}"><span class="nearpic"><img alt="" loading="lazy" src="${pic}" onerror="this.remove()">${x == null ? "" : `<b>${i + 1}</b>`}</span><span class="nearnm">${arrow} ${esc(data.maps[to].n)}<small>${sub}</small></span></a>`;
  }
  function rateBox(id, what, title) {
    const r = mapRate(rates, what, id, state.level, JOBS[state.profile?.job]);
    if (!r) return "";
    return `<div><b>${title}</b><br>Players around level ${r.lv}${r.far ? ` (too little data at your level ${state.level})` : ""}:
      <table>${r.rows.map(([label, v, players, on]) => `<tr class="${on ? "on" : ""}"><td>${label}</td><td>${v == null ? "too few players" : `${fmt(v)} / hr`}</td><td>${v == null ? "" : `${players} players`}</td></tr>`).join("")}</table></div>`;
  }
  function ratesHtml(id) {
    const html = rateBox(id, "exp", "EXP per hour on this map") + rateBox(id, "mesos", "Mesos per hour on this map");
    return html && `${html}<div>Numbers from <a href="https://mapleclassictracker.app" target="_blank" rel="noopener">Maple Classic Tracker</a>. Half of the players got more, half got less.</div>`;
  }

  function windowHtml(id, hl, from) {
    const m = data.maps[id], info = mapInfo(id), nears = near(id);
    const mobs = info.mobs.map((q, i) => [...q, q[2].length ? DOTS[i % DOTS.length] : ""]);
    const total = mobs.reduce((t, q) => t + q[1], 0);
    const at = (x, y) => `left:${x}%;top:${y}%`;
    const clamp = (v, lo) => Math.min(98, Math.max(lo, v));
    return `<div class="mw-head"><span class="mw-mark">${markIcon(id)}</span>
        <div><h3>${esc(m.n)}</h3><span class="muted small">${esc(m.s || "")} · ${esc(ctx.regionName(m.r))}</span></div>
        <button class="btn ghost" data-close title="Close" aria-label="Close">✕</button></div>
      <div class="mapnet"><div>
        ${nears.length ? `<h4>🧭 Connected maps <small>${nears.length}</small></h4>` : ""}
        ${Object.entries({ t: "↑", l: "←", r: "→", b: "↓" })
          .map(([side, arrow]) => {
            const cards = nears.map((q, i) => (q[0] === side ? nearCard(q, i, arrow) : "")).join("");
            return cards && `<div class="nears n${side}">${cards}</div>`;
          })
          .join("")}
        <div class="smapwrap"><div class="smapbox"><div class="bigmap ${info.sharp ? "" : "mini"} ${spawns ? "" : "off"} ${names ? "names" : ""}" style="--ar:${info.ar || 1.5}">
          <img alt="Map of ${esc(m.n)}" src="${info.pic}" onload="this.parentNode.style.setProperty('--ar',this.naturalWidth/this.naturalHeight)" onerror="this.closest('.smapbox').innerHTML='<div class=empty>There is no picture of this map.</div>'">
          ${mobs.map(([, , spots, c]) => spots.map(([x, y]) => `<i style="${at(x, y)};--sc:${c}"></i>`).join("")).join("")}
          ${info.npcs.map(([name, img, x, y, w]) => `<span class="npc ${hl.includes(name) ? "hl" : ""}" style="${at(x, y)};width:${w}%" title="${esc(name)}">${img ? `<img alt="" src="${esc(img)}">` : "<i></i>"}<b>${esc(name.replace(/ \(.*\)$/, ""))}</b></span>`).join("")}
          ${nears.map(([, to, x, y], i) => (x == null ? "" : `<a class="prt ${to === from ? "from" : ""}" data-go="${to}" href="#here/${to}" title="To ${esc(data.maps[to].n)}" style="${at(clamp(x, 2), clamp(y, 4))}">${i + 1}</a>`)).join("")}
        </div></div>
        <div class="mw-tools">${mobs.some((q) => q[3]) ? `<button class="chip ${spawns ? "on" : ""}" data-spawns aria-pressed="${spawns}">Show spawns</button>` : ""}${info.npcs.length ? `<button class="chip ${names ? "on" : ""}" data-names aria-pressed="${names}">NPC names</button>` : ""}<button class="btn small" data-zoom="-1" title="Zoom out" aria-label="Zoom out">−</button><button class="btn small" data-zoom="1" title="Zoom in" aria-label="Zoom in">+</button><a class="btn small" href="#here/${id}" data-close>📍 Quests on this map</a></div></div>
      </div></div>
      ${mobs.length ? `<h4>👾 Monsters here <small>${total} spawn${total === 1 ? "" : "s"}</small></h4><div class="mw-mobs">${mobs.map(([mob, n, , c]) => `<div>${mobIcon(mob)}<span><b>${c ? `<i style="--sc:${c}"></i>` : ""}${ctx.thing("mob", mob, esc(data.mobs[mob]?.name || mob))}</b><small>Lv ${data.mobs[mob]?.level ?? "?"} · 👾 ${n}</small></span></div>`).join("")}</div>${mobs.some((q) => q[3] && q[2].length < q[1]) ? `<div class="note">Some spawn spots on this map are not known yet.</div>` : ""}` : ""}
      ${info.npcs.length ? `<h4>🧑 NPCs here</h4><div class="mw-npcs">${info.npcs.map(([name, img]) => `<span class="${hl.includes(name) ? "hl" : ""}">${img ? `<img alt="" src="${esc(img)}">` : ""}${esc(name)}</span>`).join("")}</div>` : ""}
      <div class="mw-rates">${ratesHtml(id)}</div>`;
  }

  // Bring the lit NPC (or the portal you came through) into view when the map is wider than its box.
  function centre() {
    const box = dlg.querySelector(".smapbox"), t = box?.querySelector(".npc.hl") || box?.querySelector(".prt.from");
    if (!t) return;
    const b = box.getBoundingClientRect(), r = t.getBoundingClientRect();
    box.scrollLeft += r.left + r.width / 2 - b.left - b.width / 2;
    box.scrollTop += r.top - b.top - b.height / 2;
  }
  function openViewer(id, { hl = [], from = null } = {}) {
    if (!data.maps[id] || ctx.openSide("map", id, hl)) return;
    cur = { id, zoom: 1 };
    dlg.innerHTML = windowHtml(id, hl, from);
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    centre();
  }
  loadRates().then((r) => {
    rates = r;
    if (dlg.open) dlg.querySelector(".mw-rates").innerHTML = ratesHtml(cur.id);
  });
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg || e.target.closest("[data-close]")) {
      if (e.target.closest("a")) $("#questDlg").close(); // on to the "Where am I?" page
      return dlg.close();
    }
    const go = e.target.closest("[data-go]");
    if (go && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      return openViewer(go.dataset.go, { from: cur.id });
    }
    const map = dlg.querySelector(".bigmap"), z = e.target.closest("[data-zoom]");
    if (z && map) {
      cur.zoom = Math.max(1, Math.min(6, cur.zoom * (z.dataset.zoom === "1" ? 1.5 : 1 / 1.5)));
      map.style.setProperty("--z", cur.zoom);
      return centre();
    }
    const flip = (b, on, cls) => {
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on);
      map?.classList.toggle(cls, cls === "off" ? !on : on);
    };
    const sp = e.target.closest("[data-spawns]"), nm = e.target.closest("[data-names]");
    if (sp) flip(sp, (spawns = !spawns), "off");
    if (nm) flip(nm, (names = !names), "names");
  });

  // Any map name or picture with data-map opens the map window, on top of the quest it was opened from.
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.("[data-map]");
    if (!a) return;
    if (e.ctrlKey || e.metaKey || e.shiftKey) return; // let people open "Where am I?" in a new tab
    e.preventDefault();
    openViewer(a.dataset.map, { hl: (a.dataset.hl || "").split("|").filter(Boolean), from: a.dataset.from || null });
  });

  // Wide, flat maps only scroll sideways: let the mouse wheel do that.
  document.addEventListener(
    "wheel",
    (e) => {
      const box = e.target.closest?.(".mt-map, .here-img, .smapbox");
      if (!box || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const canY = box.scrollHeight > box.clientHeight + 1, canX = box.scrollWidth > box.clientWidth + 1;
      if (canX && !canY) {
        box.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    },
    { passive: false }
  );

  Object.assign(ctx, { mapView, openViewer });
}
