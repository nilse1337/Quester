import { createPlanner } from "./planner.js";

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (n) => Number(n || 0).toLocaleString("en-US");

const REGION_ORDER = ["MapleIsland", "VictoriaIsland", "Ossyria", "Other", "Event"];
const STORE = "quester.v1";

const state = Object.assign(
  {
    selected: [],
    search: "",
    regions: [],
    lvMin: 0,
    lvMax: 200,
    showEvents: false,
    showRepeat: false,
    onlySelected: false,
    level: 1,
    levelMode: "progressive",
    start: "",
  },
  JSON.parse(localStorage.getItem(STORE) || "{}")
);
const save = () => localStorage.setItem(STORE, JSON.stringify({ ...state, selected: [...selected] }));
const selected = new Set(state.selected);

let data, P, regionName;

// ---- images ------------------------------------------------------------------
const itemIcon = (id) =>
  `<img class="icon" loading="lazy" alt="" src="https://maplestory.io/api/GMS/83/item/${id}/icon" onerror="this.onerror=null;this.src='https://cdn.meowdb.com/icons/${id}.png'">`;
const mobIcon = (id) =>
  `<img class="icon" loading="lazy" alt="" src="https://meowdb.com/msclassic/monsters/sprites/mob_${id}.png" onerror="this.style.display='none'">`;
function npcImg(name) {
  const n = data.npcs[name];
  if (!n) return `<span class="npcimg">❔</span>`;
  return `<span class="npcimg"><img loading="lazy" alt="${esc(name)}" src="${esc(n.img)}" onerror="if(this.dataset.f){this.replaceWith('❔')}else{this.dataset.f=1;this.src='${esc(n.alt)}'}"></span>`;
}
const mapName = (id) => data.maps[id]?.n || "?";
const npcWhere = (name) => {
  const m = data.npcs[name]?.maps?.[0];
  return m ? `${mapName(m)}` : "anywhere";
};

// ---- quests page -------------------------------------------------------------
const isRepeat = (q) => q.flags.includes("daily") || q.flags.includes("weekly") || q.flags.includes("repeatable");
const isEvent = (q) => q.flags.includes("event");

function visibleQuests() {
  const s = state.search.trim().toLowerCase();
  return data.quests.filter((q) => {
    if (!state.showEvents && isEvent(q)) return false;
    if (!state.showRepeat && isRepeat(q)) return false;
    if (state.onlySelected && !selected.has(q.id)) return false;
    if (state.regions.length && !state.regions.includes(q.region)) return false;
    if (q.lv < state.lvMin || q.lv > state.lvMax) return false;
    if (s) {
      const hay = `${q.name} ${q.chain || ""} ${q.npc} ${q.end} ${q.need.map((n) => n.nm).join(" ")}`.toLowerCase();
      if (!hay.includes(s)) return false;
    }
    return true;
  });
}

function needSummary(q) {
  if (!q.need.length) return q.npc !== q.end ? `Talk to ${q.end}` : "Talk only";
  return q.need.map((n) => `${n.c}× ${n.nm}`).join(", ");
}

function questCard(q) {
  const tags = [];
  if (isEvent(q)) tags.push(`<span class="tag event">event</span>`);
  if (isRepeat(q)) tags.push(`<span class="tag">${q.flags.includes("daily") ? "daily" : q.flags.includes("weekly") ? "weekly" : "repeat"}</span>`);
  if (q.jobs.length && !q.jobs.includes("Beginner")) tags.push(`<span class="tag">${esc(q.jobs.join("/"))}</span>`);
  return `<label class="q ${selected.has(q.id) ? "on" : ""}" data-id="${q.id}">
    <input type="checkbox" ${selected.has(q.id) ? "checked" : ""}>
    ${npcImg(q.npc)}
    <span><div class="qname">${esc(q.name)}</div>
      <div class="qnpc">${esc(q.npc || "No NPC")} · ${esc(npcWhere(q.npc))}</div>
      <div class="qneed" title="${esc(needSummary(q))}">${esc(needSummary(q))}</div></span>
    <span class="qside"><span class="lv">Lv ${q.lv}</span>${tags.join("")}<button class="info" data-info="${q.id}" title="Details">ⓘ</button></span>
  </label>`;
}

function renderQuests() {
  const list = visibleQuests();
  const groups = new Map();
  for (const q of list) {
    if (!groups.has(q.region)) groups.set(q.region, []);
    groups.get(q.region).push(q);
  }
  let html = "";
  for (const r of REGION_ORDER.filter((r) => groups.has(r)).concat([...groups.keys()].filter((r) => !REGION_ORDER.includes(r)))) {
    const qs = groups.get(r).sort((a, b) => a.lv - b.lv || a.name.localeCompare(b.name));
    const n = qs.filter((q) => selected.has(q.id)).length;
    html += `<div class="qgroup">${esc(regionName(r))} <span class="muted">${n}/${qs.length}</span>
      <button class="btn ghost" data-grp="${r}" data-v="1">select all</button><button class="btn ghost" data-grp="${r}" data-v="0">none</button></div>`;
    html += qs.map(questCard).join("");
  }
  $("#qlist").innerHTML = html || `<div class="empty">No quests match these filters.</div>`;
  $("#listInfo").textContent = `${list.length} of ${data.quests.length} quests shown`;
  updateCount();
}
function updateCount() {
  $("#selCount").textContent = `${selected.size} selected`;
}

function setSel(ids, on) {
  for (const id of ids) on ? selected.add(id) : selected.delete(id);
  save();
  routeDirty = true;
}

function questDialog(id) {
  const q = P.qById.get(id);
  const pre = q.pre.map((p) => P.qById.get(p)?.name).filter(Boolean);
  const kindLabel = { hunt: "", quest: " — given by another quest", other: " — buy, craft or other source", unknown: " — source unknown" };
  const needs = q.need.length
    ? `<ul>${q.need
        .map((n) => {
          const k = P.needKind(n);
          const icon = n.k === "item" ? itemIcon(n.id) : mobIcon(n.id);
          const where = [...(P.needMaps(n)?.keys() || [])].slice(0, 3).map(mapName).join(", ");
          return `<li>${icon}${n.c}× ${esc(n.nm)}<span class="muted">${kindLabel[k] || ""}${where ? ` — ${esc(where)}` : ""}</span></li>`;
        })
        .join("")}</ul>`
    : `<p class="muted">No items or monsters needed.</p>`;
  const rewards = [q.exp && `${fmt(q.exp)} EXP`, q.meso && `${fmt(q.meso)} mesos`, q.fame && `+${q.fame} fame`, ...q.get.map(([i, c]) => `${c}× ${data.items[i] || i}`)].filter(Boolean);
  const dlg = $("#questDlg");
  dlg.innerHTML = `<div class="dhead">${npcImg(q.npc)}<div><h3>${esc(q.name)}</h3><div class="muted">Lv ${q.lv} · ${esc(regionName(q.region))}${q.chain ? ` · part of “${esc(q.chain)}”` : ""}</div></div><button class="btn ghost" data-close>✕</button></div>
    <p><b>Start:</b> ${esc(q.npc || "—")} <span class="muted">(${esc(npcWhere(q.npc))})</span><br><b>Turn in:</b> ${esc(q.end || "—")} <span class="muted">(${esc(npcWhere(q.end))})</span></p>
    ${q.desc ? `<p class="muted">${esc(q.desc)}</p>` : ""}
    <b>Needs</b>${needs}
    ${pre.length ? `<b>Requires first</b><ul>${pre.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}
    ${rewards.length ? `<b>Rewards</b><p>${esc(rewards.join(" · "))}</p>` : ""}
    <label class="chip ${selected.has(id) ? "on" : ""}" data-toggle="${id}">${selected.has(id) ? "Selected" : "Select this quest"}</label>`;
  dlg.showModal();
}

// ---- route page --------------------------------------------------------------
let routeDirty = true;
function renderRoute() {
  if (!routeDirty) return;
  routeDirty = false;
  const ids = [...selected];
  if (!ids.length) {
    $("#routeSummary").innerHTML = "";
    $("#routeSkipped").innerHTML = "";
    $("#route").innerHTML = `<div class="empty panel">Select quests on the <a href="#quests">Quests</a> page first.</div>`;
    return;
  }
  const r = P.plan(ids, { level: state.level, levelMode: state.levelMode, start: state.start || null });
  const hunts = r.steps.reduce((n, s) => n + s.actions.filter((a) => a.t === "hunt").length, 0);
  const regionsVisited = new Set(r.steps.map((s) => data.maps[s.map]?.r)).size;
  $("#routeSummary").innerHTML = [
    ["Quests", fmt(ids.length - r.skipped.length), `${r.skipped.length} could not be planned`, "var(--c-quests)"],
    ["Stops", fmt(r.steps.filter((s) => s.actions.some((a) => a.t !== "level")).length), `${regionsVisited} region(s)`, "var(--c-route)"],
    ["Map changes", fmt(r.totalMoves), "portals walked between stops", "var(--c-supplies)"],
    ["Hunting trips", fmt(hunts), "every trip covers all active quests", "var(--c-kills)"],
  ]
    .map(([k, v, s, c]) => `<div class="tile" style="--tc:${c}"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`)
    .join("");
  $("#routeSkipped").innerHTML = r.skipped.length
    ? `<div class="panel warnbox">Not in the route: ${r.skipped
        .map((s) => `<a class="qref" data-info="${s.id}">${esc(P.qById.get(s.id).name)}</a> <span class="muted">(${esc(s.why)})</span>`)
        .join(", ")}</div>`
    : "";

  const qa = (id) => `<a class="qref" data-info="${id}">${esc(P.qById.get(id).name)}</a>`;
  $("#route").innerHTML = r.steps
    .map((s) => {
      if (s.actions.length === 1 && s.actions[0].t === "level")
        return `<li class="stop levelup"><div>⬆️ <b>Level up to ${s.actions[0].lv}</b> <span class="muted">— the next quests unlock at this level.</span></div></li>`;
      const m = data.maps[s.map];
      const far = s.travel >= 8;
      const via = s.path && s.path.length > 2 ? s.path.slice(1, -1).map(mapName) : [];
      const acts = s.actions
        .map((a) => {
          if (a.t === "level") return `<div class="act"><span class="ico">⬆️</span><span class="verb">Level</span> reach level ${a.lv} for the next quests</div>`;
          if (a.t === "accept") return `<div class="act accept"><span class="ico">❗</span><span class="verb">Accept</span>${qa(a.q)} <span class="muted">from ${esc(P.qById.get(a.q).npc || "—")}</span></div>`;
          if (a.t === "turnin") return `<div class="act turnin"><span class="ico">✅</span><span class="verb">Turn in</span>${qa(a.q)} <span class="muted">to ${esc(P.qById.get(a.q).end || "—")}</span></div>`;
          // Merge hunts: kills of the same monster count once; items add up.
          const kills = new Map(), items = new Map();
          for (const h of a.list) {
            if (h.need.k === "mob") kills.set(h.need.id, Math.max(kills.get(h.need.id) || 0, h.need.c));
            else items.set(h.need.id, { c: (items.get(h.need.id)?.c || 0) + h.need.c, nm: h.need.nm, mobs: h.mobs });
          }
          const pills = [
            ...[...kills].map(([id, c]) => `<span class="pill">${mobIcon(id)}${c}× ${esc(data.mobs[id]?.name || id)}</span>`),
            ...[...items].map(([id, e]) => `<span class="pill">${itemIcon(id)}${e.c}× ${esc(e.nm)} <small>from ${esc(e.mobs.map((x) => data.mobs[x]?.name || x).join(" / "))}</small></span>`),
          ];
          const qs = [...new Set(a.list.map((h) => h.q))];
          return `<div class="act hunt"><span class="ico">⚔️</span><span class="verb">Hunt</span>${pills.join(" ")} <span class="muted">for ${qs.length} quest${qs.length > 1 ? "s" : ""}</span></div>`;
        })
        .join("");
      return `<li class="stop"><div>
        <div class="smap"><b>${esc(m?.n || s.map)}</b><span class="street">${esc(m?.s || "")} · ${esc(regionName(m?.r))}</span>
          ${s.travel ? `<span class="travel ${far ? "far" : ""}">${s.travel} map${s.travel > 1 ? "s" : ""} away</span>` : ""}</div>
        <div class="acts">${acts}</div>
        ${via.length ? `<div class="pathline">via ${esc(via.length > 8 ? [...via.slice(0, 4), "…", ...via.slice(-3)].join(" → ") : via.join(" → "))}</div>` : ""}
      </div></li>`;
    })
    .join("");
}

// ---- supplies page -----------------------------------------------------------
function renderSupplies() {
  const req = P.requirements([...selected]);
  const srcText = (e) => {
    if (e.kind === "quest") return "Given by another quest";
    if (e.kind === "other") return "Buy, craft or other source";
    const mobs = e.sources.map((s) => `${data.mobs[s.mob]?.name || s.mob} (${(s.p * 100).toFixed(s.p < 0.01 ? 2 : 1)}%)`).join(", ");
    const maps = e.maps.map((m) => mapName(m.map)).join(", ");
    return `${mobs}${maps ? `<br>Best maps: ${esc(maps)}` : ""}`;
  };
  $("#itemTable").innerHTML = req.items.length
    ? `<tr><th>Item</th><th style="text-align:right">Total</th><th>Where</th></tr>` +
      req.items
        .map((e) => `<tr><td>${itemIcon(e.id)}${esc(e.name)}<div class="src">${e.quests.length} quest${e.quests.length > 1 ? "s" : ""}</div></td><td class="n">${fmt(e.total)}</td><td class="src">${srcText(e)}</td></tr>`)
        .join("")
    : `<tr><td class="muted">No items needed.</td></tr>`;
  $("#killTable").innerHTML = req.kills.length
    ? `<tr><th>Monster</th><th style="text-align:right">Kills</th><th>Where</th></tr>` +
      req.kills
        .map((e) => `<tr><td>${mobIcon(e.id)}${esc(e.name)} <span class="muted">Lv ${data.mobs[e.id]?.level ?? "?"}</span><div class="src">${e.quests.length} quest${e.quests.length > 1 ? "s" : ""}${e.quests.length > 1 ? ` · ${fmt(e.sum)} if done one by one` : ""}</div></td><td class="n">${fmt(e.max)}</td><td class="src">${esc(e.maps.map((m) => mapName(m.map)).join(", ") || "Unknown")}</td></tr>`)
        .join("")
    : `<tr><td class="muted">No monsters to hunt.</td></tr>`;
}

// ---- navigation --------------------------------------------------------------
function show(page) {
  if (!["quests", "route", "supplies"].includes(page)) page = "quests";
  document.querySelectorAll(".page").forEach((p) => p.classList.toggle("on", p.id === `page-${page}`));
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.dataset.page === page));
  if (page === "route") renderRoute();
  if (page === "supplies") renderSupplies();
  window.scrollTo({ top: 0 });
}

// ---- boot --------------------------------------------------------------------
async function boot() {
  data = await (await fetch("data/quester.json", { cache: "no-cache" })).json();
  P = createPlanner(data);
  regionName = (r) => data.regions[r] || r || "Other";
  $("#dataInfo").textContent = `${data.quests.length} quests · data updated ${new Date(data.updated).toLocaleString()}`;

  // Drop stale ids from older data.
  for (const id of [...selected]) if (!P.qById.has(id)) selected.delete(id);

  // Filters
  const regions = REGION_ORDER.filter((r) => data.quests.some((q) => q.region === r));
  $("#regionChips").innerHTML = regions.map((r) => `<span class="chip ${state.regions.includes(r) ? "on" : ""}" data-region="${r}">${esc(regionName(r))}</span>`).join("");
  $("#search").value = state.search;
  $("#lvMin").value = state.lvMin;
  $("#lvMax").value = state.lvMax;
  $("#chipEvents").classList.toggle("on", state.showEvents);
  $("#chipRepeat").classList.toggle("on", state.showRepeat);
  $("#chipSelected").classList.toggle("on", state.onlySelected);
  $("#myLevel").value = state.level;
  $("#levelMode").value = state.levelMode;
  const towns = Object.entries(data.maps)
    .filter(([, m]) => m.t && ["MapleIsland", "VictoriaIsland", "Ossyria"].includes(m.r) && !/shop|store|house|surgery|salon|skin|hotel|<|department/i.test(m.n))
    .sort((a, b) => REGION_ORDER.indexOf(a[1].r) - REGION_ORDER.indexOf(b[1].r) || a[1].n.localeCompare(b[1].n));
  const seenNames = new Set();
  $("#startMap").innerHTML += towns
    .filter(([, m]) => !seenNames.has(m.n) && seenNames.add(m.n))
    .map(([id, m]) => `<option value="${id}">${esc(m.n)} (${esc(regionName(m.r))})</option>`)
    .join("");
  $("#startMap").value = state.start;

  let t;
  $("#search").addEventListener("input", (e) => {
    clearTimeout(t);
    t = setTimeout(() => {
      state.search = e.target.value;
      save();
      renderQuests();
    }, 120);
  });
  for (const k of ["lvMin", "lvMax"])
    $(`#${k}`).addEventListener("change", (e) => {
      state[k] = Number(e.target.value) || (k === "lvMax" ? 200 : 0);
      save();
      renderQuests();
    });
  $("#regionChips").addEventListener("click", (e) => {
    const r = e.target.closest("[data-region]")?.dataset.region;
    if (!r) return;
    state.regions = state.regions.includes(r) ? state.regions.filter((x) => x !== r) : [...state.regions, r];
    e.target.classList.toggle("on");
    save();
    renderQuests();
  });
  const flagChip = (el, key) =>
    el.addEventListener("click", () => {
      state[key] = !state[key];
      el.classList.toggle("on", state[key]);
      save();
      renderQuests();
    });
  flagChip($("#chipEvents"), "showEvents");
  flagChip($("#chipRepeat"), "showRepeat");
  flagChip($("#chipSelected"), "onlySelected");

  $("#selVisible").onclick = () => (setSel(visibleQuests().map((q) => q.id), true), renderQuests());
  $("#unselVisible").onclick = () => (setSel(visibleQuests().map((q) => q.id), false), renderQuests());
  $("#selAll").onclick = () => (setSel(data.quests.filter((q) => !isEvent(q) && !isRepeat(q)).map((q) => q.id), true), renderQuests());
  $("#selNone").onclick = () => {
    if (selected.size && !confirm(`Clear all ${selected.size} selected quests?`)) return;
    setSel([...selected], false);
    renderQuests();
  };

  $("#qlist").addEventListener("click", (e) => {
    const info = e.target.closest("[data-info]");
    if (info) {
      e.preventDefault();
      return questDialog(info.dataset.info);
    }
    const grp = e.target.closest("[data-grp]");
    if (grp) {
      setSel(visibleQuests().filter((q) => q.region === grp.dataset.grp).map((q) => q.id), grp.dataset.v === "1");
      return renderQuests();
    }
    const card = e.target.closest(".q");
    if (!card || e.target.tagName !== "INPUT") return;
    setSel([card.dataset.id], e.target.checked);
    card.classList.toggle("on", e.target.checked);
    updateCount();
  });
  document.addEventListener("click", (e) => {
    const info = e.target.closest("#page-route [data-info]");
    if (info) questDialog(info.dataset.info);
  });
  $("#questDlg").addEventListener("click", (e) => {
    const dlg = $("#questDlg");
    if (e.target === dlg || e.target.closest("[data-close]")) dlg.close();
    const tog = e.target.closest("[data-toggle]");
    if (tog) {
      const id = tog.dataset.toggle;
      setSel([id], !selected.has(id));
      dlg.close();
      renderQuests();
      if (location.hash === "#route") renderRoute();
    }
  });

  const routeOpt = (id, key, num) =>
    $(id).addEventListener("change", (e) => {
      state[key] = num ? Math.max(1, Number(e.target.value) || 1) : e.target.value;
      save();
      routeDirty = true;
      renderRoute();
    });
  routeOpt("#myLevel", "level", true);
  routeOpt("#levelMode", "levelMode");
  routeOpt("#startMap", "start");

  renderQuests();
  window.addEventListener("hashchange", () => show(location.hash.slice(1)));
  show(location.hash.slice(1));
}

boot().catch((e) => {
  console.error(e);
  $("#qlist").innerHTML = `<div class="empty">Could not load quest data. ${esc(e.message)}</div>`;
});
