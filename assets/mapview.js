// Map pictures with NPCs and portals drawn on them, a zoomable map viewer, and the
// sizing logic shared by the hover card, the route and "Where am I?".
//
// NPC and portal positions come from MeowDB (maps[].np / maps[].p, world coordinates);
// maps[].mm = [width, height, centreX, centreY] places them on the minimap picture.

export function initMapView(ctx) {
  const { data, esc, $, minimap, mapImgErr } = ctx;

  const pos = (m, x, y) => {
    const [w, h, cx, cy] = m.mm;
    const l = ((x + cx) / w) * 100, t = ((y + cy) / h) * 100;
    return l < -2 || l > 102 || t < -2 || t > 102 ? null : `left:${l.toFixed(2)}%;top:${t.toFixed(2)}%`;
  };

  // fit: {w, h} box in CSS px the picture should fit in, min/max scale.
  // hl: NPC names to light up. from: map id whose portal is lit up ("you come in here").
  function mapView(id, { fit = { w: 520, h: 260 }, min = 1, max = 4, hl = [], from = null, labels = false } = {}) {
    const m = data.maps[id];
    if (!m) return "";
    const hls = new Set(hl.filter(Boolean));
    let marks = "";
    if (m.mm) {
      for (const [name, x, y] of m.np || []) {
        const st = pos(m, x, y);
        if (!st) continue;
        const n = data.npcs[name];
        const on = hls.has(name);
        marks += `<span class="mk npc ${on ? "hl" : ""} ${n ? "qn" : ""}" style="${st}" title="${esc(name)}">${
          n ? `<img alt="" src="${esc(n.img)}" onerror="this.replaceWith(document.createElement('i'))">` : "<i></i>"
        }<b>${esc(name)}</b></span>`;
      }
      for (const [x, y, to] of m.p || []) {
        const st = pos(m, x, y);
        if (!st || !data.maps[to]) continue;
        marks += `<span class="mk portal ${to === from ? "hl" : ""}" style="${st}" data-map="${to}" data-portal title="To ${esc(data.maps[to].n)}"><i>🌀</i><b>${esc(data.maps[to].n)}</b></span>`;
      }
    }
    const f = esc(JSON.stringify({ ...fit, min, max }));
    return `<span class="mv ${labels ? "labels" : ""}" data-fit="${f}"><img alt="" src="${minimap(id)}" onload="__mvFit(this)" onerror="${mapImgErr(id, "this.closest('.mv').classList.add('none')")}">${marks}</span>`;
  }

  // Size the picture once it is loaded: as large as fits, within min..max times its size.
  window.__mvFit = (img) => {
    const mv = img.closest(".mv");
    const f = JSON.parse(mv.dataset.fit);
    const nw = img.naturalWidth, nh = img.naturalHeight;
    let s = Math.min(f.w / nw, f.h / nh);
    if (f.minH) s = Math.max(s, f.minH / nh);
    s = Math.max(f.min, Math.min(f.max, s));
    if (mv.dataset.zoom) s *= Number(mv.dataset.zoom);
    mv.dataset.base = s;
    img.style.width = `${Math.round(nw * s)}px`;
    mv.classList.add("ready");
    mv.dispatchEvent(new CustomEvent("mvready", { bubbles: true }));
  };

  // ---- viewer -------------------------------------------------------------
  const dlg = $("#mapDlg");
  let cur = null;
  function openViewer(id, { hl = [], from = null } = {}) {
    const m = data.maps[id];
    if (!m) return;
    cur = { id, hl, from, zoom: 1 };
    const npcs = (m.np || []).map((n) => n[0]);
    const lit = hl.filter((n) => npcs.includes(n));
    dlg.innerHTML = `<div class="mvd-head">
        <div><b>${esc(m.n)}</b><span class="muted small">${esc(m.s || "")} · ${esc(ctx.regionName(m.r))}${lit.length ? ` · <span class="hltxt">● ${esc(lit.join(", "))}</span>` : ""}</span></div>
        <span class="mvd-tools">
          <button class="btn small" data-zoom="-1" title="Zoom out">−</button><button class="btn small" data-zoom="1" title="Zoom in">+</button>
          <span class="chip ${dlg.dataset.labels === "1" ? "on" : ""}" data-labels title="Show every name">Names</span>
          <a class="btn small" href="#here/${id}" data-close>📍 Quests on this map</a>
          <button class="btn ghost" data-close title="Close">✕</button>
        </span></div>
      <div class="mvd-body">${mapView(id, { fit: { w: innerWidth - 90, h: innerHeight * 0.72, minH: 320 }, min: 1, max: 6, hl, from, labels: dlg.dataset.labels === "1" })}</div>
      <div class="muted small mvd-foot">🌀 portals: click one to look at the next map. Scroll to move around.</div>`;
    if (!dlg.open) dlg.showModal();
  }
  // centre the lit NPC (or portal) once the picture has its size
  dlg.addEventListener("mvready", () => {
    const body = dlg.querySelector(".mvd-body");
    const t = body.querySelector(".mk.npc.hl") || body.querySelector(".mk.portal.hl");
    if (!t) return;
    const b = body.getBoundingClientRect(), r = t.getBoundingClientRect();
    body.scrollLeft += r.left - b.left - b.width / 2;
    body.scrollTop += r.top - b.top - b.height / 2;
  });
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg || e.target.closest("[data-close]")) return dlg.close();
    const z = e.target.closest("[data-zoom]");
    if (z) {
      const mv = dlg.querySelector(".mv"), img = mv?.querySelector("img");
      if (!img?.naturalWidth) return;
      const body = dlg.querySelector(".mvd-body");
      const cxr = (body.scrollLeft + body.clientWidth / 2) / body.scrollWidth, cyr = (body.scrollTop + body.clientHeight / 2) / body.scrollHeight;
      cur.zoom = Math.max(0.5, Math.min(4, cur.zoom * (z.dataset.zoom === "1" ? 1.5 : 1 / 1.5)));
      img.style.width = `${Math.round(img.naturalWidth * Number(mv.dataset.base) * cur.zoom)}px`;
      body.scrollLeft = cxr * body.scrollWidth - body.clientWidth / 2;
      body.scrollTop = cyr * body.scrollHeight - body.clientHeight / 2;
      return;
    }
    if (e.target.closest("[data-labels]")) {
      dlg.dataset.labels = dlg.dataset.labels === "1" ? "" : "1";
      e.target.closest("[data-labels]").classList.toggle("on");
      dlg.querySelector(".mv")?.classList.toggle("labels", dlg.dataset.labels === "1");
      return;
    }
    const p = e.target.closest("[data-portal]");
    if (p) {
      e.preventDefault();
      openViewer(p.dataset.map, { from: cur.id });
    }
  });

  // Any map name or picture with data-map opens the viewer (portal markers inside it are handled above).
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.("[data-map]");
    if (!a || a.closest("#mapDlg")) return;
    if (e.ctrlKey || e.metaKey || e.shiftKey) return; // let people open "Where am I?" in a new tab
    e.preventDefault();
    if (a.closest("#questDlg")) $("#questDlg").close();
    openViewer(a.dataset.map, { hl: (a.dataset.hl || "").split("|").filter(Boolean), from: a.dataset.from || null });
  });

  // Wide, flat maps only scroll sideways: let the mouse wheel do that.
  document.addEventListener(
    "wheel",
    (e) => {
      const box = e.target.closest?.(".mt-map, .here-img, .mvd-body");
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
