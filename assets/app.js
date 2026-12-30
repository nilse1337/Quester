import { createPlanner } from "./planner.js";
import { CLOSED, openQuests } from "./closed.js";
import { initMapTip } from "./maptip.js";
import { HIDDEN } from "./inventory.js";
import { initMapView } from "./mapview.js";
import { initSide } from "./side.js";
import { initAccount } from "./account.js";
import { initDamageCheck } from "./damagecheck.js";
import { initHere } from "./here.js";
import { initScan } from "./scan.js";
import { initProfile } from "./profile.js";
import { initWelcome } from "./welcome.js";
import { initFeedback } from "./feedback.js";
import { initFooter } from "./footer.js";
import { initDcHead } from "./dchead.js";
import { initItems } from "./items.js";
import { WORLDS, loadPrices, priceOf, tradeable } from "./prices.js";

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (n) => Number(n || 0).toLocaleString("en-US");

const REGION_ORDER = ["MapleIsland", "VictoriaIsland", "Ossyria", "Other", "Event"];
const PAGES = ["quests", "route", "supplies", "here"];
const STORE = "quester.v1";

const state = Object.assign(
  {
    selected: [],
    search: "",
    regions: [],
    lvMin: 0,
    lvMax: 200,
    fitLevel: false,
    sortBy: "level",
    showEvents: false,
    showRepeat: false,
    onlySelected: false,
    level: 1,
    levelMode: "progressive",
    start: "",
    world: "", // Free Market prices: windia (default) or zenith
    hideHowto: false,
    stepsDone: [],
    hereMap: "",
    hereFit: true,
    hereRepeat: false,
    scanned: [],
    done: [],
    profile: null, // {job, log: quest ids in the quest log, syncedAt, at} (see profile.js), dc: character followed on damagecheck.it
  },
  JSON.parse(localStorage.getItem(STORE) || "{}")
);
const selected = new Set(state.selected);
const done = new Set(state.done);
const stepsDone = new Set(state.stepsDone);
const save = () => {
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...state, selected: [...selected], done: [...done], stepsDone: [...stepsDone] }));
  } catch {} // full: the space is shared with damagecheck.it. The Discord account still gets the change
  ctxRef?.onSaved?.();
};
// What is kept in sync between devices when logged in (see account.js).
const syncData = () => ({ selected: [...selected], done: [...done], stepsDone: [...stepsDone], scanned: state.scanned || [], level: state.level, profile: state.profile });
// Syncs before 28 December 2026 marked HIDDEN quests as done: put them back once.
function reopenHidden() {
  const p = state.profile;
  if (!p?.syncedAt || p.syncedAt > Date.UTC(2026, 11, 29) || p.hiddenBack) return;
  for (const id of HIDDEN) done.delete(id);
  p.hiddenBack = true;
}
function applySynced(d) {
  const fill = (set, list) => {
    set.clear();
    for (const id of list || []) set.add(id);
  };
  fill(done, (d.done || []).filter((id) => P.qById.has(id)));
  fill(selected, (d.selected || []).filter((id) => P.qById.has(id) && !done.has(id)));
  fill(stepsDone, d.stepsDone);
  state.scanned = (d.scanned || []).filter((id) => P.qById.has(id));
  if (d.level) state.level = d.level;
  if (d.profile) state.profile = d.profile;
  reopenHidden();
  ctxRef.applying = true;
  save();
  ctxRef.applying = false;
  $("#myLevel").value = state.level;
  routeDirty = true;
  ctxRef.onDoneChanged?.();
  selectionChanged();
  if (location.hash.startsWith("#route")) renderRoute();
  ctxRef.onProfileChanged?.();
  ctxRef.onSyncDone?.();
}

let data, P, regionName;

// ---- images & links ----------------------------------------------------------
// Pictures come from maplestory.io's Classic World data (region MCW), which uses the same ids as
// data/quester.json. What it lacks: monsters of Ossyria (mobs[].gms = their id in GMS) and some
// maps, mostly shops (maps[].pic = 1: the picture is in assets/maps/).
const MCW = "https://maplestory.io/api/MCW/3.1";
const icon = (src) => `<img class="icon" loading="lazy" alt="" src="${src}" onerror="this.style.display='none'">`;
const itemIcon = (id) => icon(`${MCW}/item/${id}/icon`);
const mobIcon = (id) => icon(data.mobs[id]?.gms ? `https://maplestory.io/api/GMS/83/mob/${data.mobs[id].gms}/icon` : `${MCW}/mob/${id}/icon`);
function npcImg(name, cls = "npcimg") {
  const n = data.npcs[name];
  if (!n) return `<span class="${cls}">❔</span>`;
  return `<span class="${cls}"><img loading="lazy" alt="${esc(name)}" src="${esc(n.img)}" onerror="if(this.dataset.f||!${n.alt ? 1 : 0}){this.replaceWith('❔')}else{this.dataset.f=1;this.src='${esc(n.alt)}'}"></span>`;
}
const mapName = (id) => data.maps[id]?.n || "?";
const mobName = (id) => data.mobs[id]?.name || id;
// Something that opens a window at the side (see side.js): thing("item" | "mob", id, html). Plain text when there is no window for it.
const thing = (kind, id, html, cls = "tlink", title = "") =>
  ctxRef.hasWindow(kind, id) ? `<button type="button" class="${cls}" data-${kind}="${id}"${title ? ` title="${title}"` : ""}>${html}</button>` : `<span class="${cls === "tlink" ? "" : cls}"${title ? ` title="${title}"` : ""}>${html}</span>`;
// The name of an NPC: opens the map it stands on.
const npcLink = (name, html = esc(name), cls = "tlink") => (npcMap(name) ? `<button type="button" class="${cls}" data-npc="${esc(name)}" title="Show ${esc(name)} on the map">${html}</button>` : html);

// "reward of [quest]" for items that other quests hand out.
const rewardFrom = (id) => {
  const by = data.quests.filter((q) => q.get.some(([i]) => i === id) || q.give.includes(id)).slice(0, 3);
  return by.length ? `reward of ${by.map((q) => `<a class="qref" data-info="${q.id}">${esc(q.name)}</a> (${esc(q.npc || "no NPC")})`).join(" / ")}` : "";
};

// ---- Free Market prices (Cozy Markets) ----------------------------------------
let prices = null;
const world = () => (WORLDS[state.world] ? state.world : "windia");
const meso = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0).replace(/\.0$/, "")}m` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : fmt(Math.round(n)));
const priceLine = (p, count) => `💰 ~${meso(p.each)}${count > 1 ? ` each · ~${meso(p.each * count)} for ${fmt(count)}` : ""}`;
// What pops up behind a reward; nothing as long as there are no prices at all.
function priceText(id, name, count) {
  const p = priceOf(prices, world(), id, name);
  return p ? priceLine(p, count) : prices && (tradeable(id) ? "No price yet" : "Can't be traded");
}
// "💰 ~120 each · ~6,000 for 50", or nothing when the item has no usual price.
function priceTag(id, name, count) {
  const p = priceOf(prices, world(), id, name);
  if (!p) return "";
  const tip = `Usual price on the ${WORLDS[world()]} Free Market, ${p.sold ? "from sales" : "from listings"}: ${p.sales} sold and ${p.listings} listed this week. Prices from Cozy Markets.`;
  return `<a class="price" href="${esc(p.url)}" target="_blank" rel="noopener" title="${esc(tip)}">${priceLine(p, count)}</a>`;
}

// A map name that shows directions on hover and opens "Where am I?" on click.
// hl: NPC names to light up on the map, from: the map you come from (its portal is lit up).
const mapAttrs = (id, hl = [], from = null) =>
  `data-map="${id}"${hl.filter(Boolean).length ? ` data-hl="${esc(hl.filter(Boolean).join("|"))}"` : ""}${from ? ` data-from="${from}"` : ""}`;
const mapLink = (id, label, hl, from) =>
  data.maps[id] ? `<a class="mapref" ${mapAttrs(id, hl, from)} href="#here/${id}">${esc(label ?? mapName(id))}</a>` : esc(label ?? "?");
const npcMap = (name) => data.npcs[name]?.maps?.[0] || null;
const npcWhere = (name) => {
  const m = npcMap(name);
  return m ? mapLink(m, undefined, [name]) : "anywhere";
};
const minimap = (id) => (data.maps[id]?.pic ? `assets/maps/${id}.png` : `${MCW}/map/${Number(id)}/minimap`);

// ---- selection ---------------------------------------------------------------
let routeDirty = true;
function setSel(ids, on) {
  // "Select all" lists can hold done quests; those stay out of the selection.
  for (const id of ids) on && !done.has(id) ? selected.add(id) : selected.delete(id);
  save();
  routeDirty = true;
  updateCount();
}
// Done quests leave the selection and move to the "Done quests" list in Settings.
function setDone(ids, on) {
  for (const id of ids) {
    if (on) {
      done.add(id);
      selected.delete(id);
    } else done.delete(id);
  }
  save();
  routeDirty = true;
  updateCount();
  ctxRef?.onDoneChanged?.();
}
// Mark the whole selection as done, with a short chance to take it back.
let toastTimer;
function markSelectionDone() {
  const ids = [...selected];
  if (!ids.length) return;
  setDone(ids, true);
  selectionChanged();
  $("#doneToastText").textContent = `✔ ${ids.length} quest${ids.length === 1 ? "" : "s"} marked as done`;
  $("#doneToast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#doneToast").hidden = true), 10000);
  $("#doneToastClose").onclick = () => ($("#doneToast").hidden = true);
  $("#doneToastUndo").onclick = () => {
    clearTimeout(toastTimer);
    $("#doneToast").hidden = true;
    setDone(ids, false);
    setSel(ids, true);
    selectionChanged();
  };
}
let ctxRef = null;

// Everything the selected quests give back.
function rewardTotals(ids) {
  const t = { exp: 0, meso: 0, fame: 0, items: new Map() };
  for (const id of ids) {
    const q = P.qById.get(id);
    if (!q) continue;
    t.exp += q.exp || 0;
    t.meso += q.meso || 0;
    t.fame += q.fame || 0;
    for (const [i, c] of q.get) if (c > 0) t.items.set(i, (t.items.get(i) || 0) + c);
  }
  return t;
}
// A reward item: a click opens its window, mouse-over shows its price (see items.js).
const itemPill = ([i, c]) => `<button class="pill" data-item="${i}" data-count="${c}">${itemIcon(i)}${fmt(c)}× ${esc(data.items[i] || i)}</button>`;
function rewardLine(t) {
  const n = [...t.items.values()].reduce((a, b) => a + b, 0);
  return [
    `<span class="rw" title="EXP">⭐ <b>${fmt(t.exp)}</b> EXP</span>`,
    `<span class="rw" title="Mesos">💰 <b>${fmt(t.meso)}</b> mesos</span>`,
    t.fame ? `<span class="rw" title="Fame">👍 <b>${fmt(t.fame)}</b> fame</span>` : "",
    n ? `<span class="rw" title="${esc([...t.items].map(([i, c]) => `${c}× ${data.items[i] || i}`).join("\n"))}">🎁 <b>${fmt(n)}</b> item${n === 1 ? "" : "s"}</span>` : "",
  ].join("");
}

function updateCount() {
  const n = selected.size;
  $("#selCount").textContent = `${n} selected`;
  $("#planCount").textContent = n ? `(${n})` : "";
  $("#nextbar").classList.toggle("on", n > 0);
  $("#undoCount").textContent = n;
  $("#doneCount").textContent = n;
  $("#nextInfo").innerHTML = n ? `<span class="rwline">${rewardLine(rewardTotals([...selected]))}</span>` : "";
}

// ---- quests page -------------------------------------------------------------
const isRepeat = (q) => q.flags.includes("daily") || q.flags.includes("weekly") || q.flags.includes("repeatable");
const isEvent = (q) => q.flags.includes("event");

// The quests to pick from or, with wantDone, the finished ones for the "Quests done" section.
// That section shows every finished quest: only search, area and level range narrow it down.
function visibleQuests(wantDone = false) {
  const s = state.search.trim().toLowerCase();
  return data.quests.filter((q) => {
    if (done.has(q.id) !== wantDone) return false;
    if (!wantDone && !state.showEvents && isEvent(q)) return false;
    if (!wantDone && !state.showRepeat && isRepeat(q)) return false;
    if (state.onlySelected && !selected.has(q.id)) return false;
    if (state.regions.length && !state.regions.includes(q.region)) return false;
    if (q.lv < state.lvMin || q.lv > state.lvMax) return false;
    if (!wantDone && state.fitLevel && q.lv > state.level) return false;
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

function questTags(q) {
  const tags = [];
  if (isEvent(q)) tags.push(`<span class="tag event">event</span>`);
  if (isRepeat(q)) tags.push(`<span class="tag">${q.flags.includes("daily") ? "daily" : q.flags.includes("weekly") ? "weekly" : "repeat"}</span>`);
  if (q.jobs.length && !q.jobs.includes("Beginner")) tags.push(`<span class="tag">${esc(q.jobs.join("/"))}</span>`);
  return tags.join("");
}

function questCard(q) {
  const on = selected.has(q.id);
  const over = q.lv > state.level;
  return `<label class="q ${on ? "on" : ""}" data-id="${q.id}">
    <input type="checkbox" ${on ? "checked" : ""}>
    ${npcImg(q.npc)}
    <span class="qmid"><div class="qname">${esc(q.name)}</div>
      <div class="qnpc">${npcLink(q.npc, esc(q.npc || "No NPC"))} · ${npcWhere(q.npc)}</div>
      <div class="qneed" title="${esc(needSummary(q))}">${esc(needSummary(q))}</div></span>
    <span class="qside"><span class="lv ${over ? "over" : ""}" title="${over ? "Above your level" : ""}">Lv ${q.lv}</span>${questTags(q)}<span class="qbtns"><button class="donebtn" data-done="${q.id}" title="Mark as done">✔</button><button class="info" data-info="${q.id}" title="Details">ⓘ</button></span></span>
  </label>`;
}

// A finished quest: greyed out with a red DONE stamp (undo is in Settings and in the details).
function doneCard(q) {
  return `<div class="q isdone" data-id="${q.id}">
    ${npcImg(q.npc)}
    <span class="qmid"><div class="qname">${esc(q.name)}</div>
      <div class="qnpc">${npcLink(q.npc, esc(q.npc || "No NPC"))} · ${npcWhere(q.npc)}</div>
      <div class="qneed" title="${esc(needSummary(q))}">${esc(needSummary(q))}</div></span>
    <span class="qside"><span class="lv">Lv ${q.lv}</span>${questTags(q)}<button class="info" data-info="${q.id}" title="Details">ⓘ</button></span>
    <span class="stamp">DONE</span>
  </div>`;
}

// Groups for the current sort: [{key, title(html), quests}]
function groupQuests(list) {
  const groups = new Map();
  const add = (key, title, q) => {
    if (!groups.has(key)) groups.set(key, { key, title, quests: [] });
    groups.get(key).quests.push(q);
  };
  if (state.sortBy === "name") {
    const clean = (s) => s.replace(/^\[[^\]]*\]\s*/, "");
    list = [...list].sort((a, b) => clean(a.name).localeCompare(clean(b.name)) || a.lv - b.lv);
    for (const q of list) {
      const c = clean(q.name)[0]?.toUpperCase() || "#";
      const k = /[A-Z]/.test(c) ? c : "#";
      add(k, `<span class="letter">${k}</span>`, q);
    }
    return [...groups.values()];
  }
  if (state.sortBy === "npc") {
    list = [...list].sort((a, b) => !a.npc - !b.npc || (a.npc || "").localeCompare(b.npc || "") || a.lv - b.lv || a.name.localeCompare(b.name));
    for (const q of list) {
      const n = q.npc || "";
      add(n, n ? `${npcImg(n, "npcmini")} ${esc(n)} <span class="muted small">· ${npcWhere(n)}</span>` : "No NPC", q);
    }
    return [...groups.values()];
  }
  for (const q of list) add(q.region, esc(regionName(q.region)), q);
  const order = REGION_ORDER.filter((r) => groups.has(r)).concat([...groups.keys()].filter((r) => !REGION_ORDER.includes(r)));
  return order.map((r) => {
    const g = groups.get(r);
    g.quests.sort((a, b) => a.lv - b.lv || a.name.localeCompare(b.name));
    return g;
  });
}

// Completed / total quests per area. Search and level filters don't change this;
// events and daily/weekly quests only count while their filter shows them.
function areaProgress() {
  const areas = new Map();
  for (const q of data.quests) {
    if ((!state.showEvents && isEvent(q)) || (!state.showRepeat && isRepeat(q))) continue;
    if (!areas.has(q.region)) areas.set(q.region, { done: 0, total: 0 });
    const a = areas.get(q.region);
    a.total++;
    if (done.has(q.id)) a.done++;
  }
  return areas;
}
function progressHtml({ done: n, total }) {
  const pct = (n / total) * 100;
  return `<span class="gprog ${n === total ? "full" : ""}" title="${n} of ${total} quests in this area completed"><span class="gbar"><i style="width:${pct.toFixed(1)}%"></i></span><b>${n}/${total}</b> completed</span>`;
}

// The area filter shows the same progress, so it is visible in every sort order.
function renderRegionChips(progress) {
  const regions = REGION_ORDER.filter((r) => data.quests.some((q) => q.region === r));
  $("#regionChips").innerHTML = regions
    .map((r) => {
      const a = progress.get(r);
      const count = a ? ` <b class="chipcount ${a.done === a.total ? "full" : ""}">${a.done}/${a.total}</b>` : "";
      return `<span class="chip ${state.regions.includes(r) ? "on" : ""}" data-region="${r}"${a ? ` title="${a.done} of ${a.total} quests completed"` : ""}>${esc(regionName(r))}${count}</span>`;
    })
    .join("");
}

let lastGroups = new Map();
// Groups start collapsed; opened groups are remembered per sort mode, e.g. "region:VictoriaIsland".
const expanded = new Set(state.expanded || []);
const collapseKey = (k) => `${state.sortBy || "region"}:${k}`;
// While searching, every group with a match is shown open.
const isShut = (k) => !state.search?.trim() && !expanded.has(collapseKey(k));
function setFold(keys, shut) {
  for (const k of keys) shut ? expanded.delete(collapseKey(k)) : expanded.add(collapseKey(k));
  state.expanded = [...expanded];
  delete state.collapsed;
  save();
  renderQuests();
}
// "Quests done" below the list, with the same groups as the list itself.
const DONE_KEY = "@done";
function doneSection() {
  const list = visibleQuests(true);
  if (!list.length) return "";
  const head = (key, title, n, cls) => {
    const shut = isShut(key);
    return `<div class="qgroup ${cls} ${shut ? "shut" : ""}"><button class="gtoggle" data-fold="${esc(key)}" title="${shut ? "Expand" : "Collapse"}" aria-expanded="${!shut}"><span class="chev">▾</span><span class="gtitle">${title}</span> <span class="gcount">${n} done</span></button></div>`;
  };
  let html = head(DONE_KEY, "✔ Quests done", list.length, "donehead");
  if (isShut(DONE_KEY)) return html;
  for (const g of groupQuests(list)) {
    const key = `${DONE_KEY}:${g.key}`;
    html += head(key, g.title, g.quests.length, "donesub");
    if (!isShut(key)) html += g.quests.map(doneCard).join("");
  }
  return html;
}
function renderQuests() {
  const list = visibleQuests();
  const groups = groupQuests(list);
  lastGroups = new Map(groups.map((g) => [g.key, g.quests.map((q) => q.id)]));
  const byArea = !["name", "npc"].includes(state.sortBy);
  const allProgress = areaProgress();
  const progress = byArea ? allProgress : new Map();
  renderRegionChips(allProgress);
  let html = "";
  for (const g of groups) {
    const n = g.quests.filter((q) => selected.has(q.id)).length;
    const shut = isShut(g.key);
    html += `<div class="qgroup ${shut ? "shut" : ""}"><button class="gtoggle" data-fold="${esc(g.key)}" title="${shut ? "Expand" : "Collapse"}" aria-expanded="${!shut}"><span class="chev">▾</span><span class="gtitle">${g.title}</span> ${progress.has(g.key) ? progressHtml(progress.get(g.key)) : ""}<span class="gcount" title="${n} of ${g.quests.length} shown quests selected">${n}/${g.quests.length} selected</span></button>
      <button class="btn ghost small" data-grp="${esc(g.key)}" data-v="1">select all</button><button class="btn ghost small" data-grp="${esc(g.key)}" data-v="0">none</button></div>`;
    if (!shut) html += g.quests.map(questCard).join("");
  }
  // Finished areas have no quests left to list, but keep their header.
  if (!state.search.trim() && !state.onlySelected)
    for (const [r, a] of progress)
      if (a.done === a.total && (!state.regions.length || state.regions.includes(r)))
        html += `<div class="qgroup shut"><span class="gtoggle"><span class="gtitle">✔ ${esc(regionName(r))}</span> ${progressHtml(a)}</span></div>`;
  if (groups.length > 1)
    html = `<div class="qgroup foldall"><button class="btn ghost small" data-foldall="1">▸ Collapse all</button><button class="btn ghost small" data-foldall="0">▾ Expand all</button></div>` + html;
  $("#qlist").innerHTML = (html || `<div class="empty">No quests match these filters.</div>`) + doneSection();
  $("#listInfo").textContent = `${list.length} of ${data.quests.length} quests shown${done.size ? ` · ${done.size} done (at the bottom)` : ""}`;
  updateCount();
  if ($("#settingsDlg").open) renderSettings();
}

// Settings: every done quest, each with its own undo.
function renderSettings() {
  const s = $("#setSearch").value.trim().toLowerCase();
  const list = data.quests
    .filter((q) => done.has(q.id) && `${q.name} ${q.npc}`.toLowerCase().includes(s))
    .sort((a, b) => a.lv - b.lv || a.name.localeCompare(b.name));
  $("#setCount").textContent = done.size;
  $("#setList").innerHTML =
    list
      .map(
        (q) => `<div class="setrow">${npcImg(q.npc, "npcmini")}<div><div class="qname">${esc(q.name)}</div><div class="qnpc">${esc(q.npc || "No NPC")} · Lv ${q.lv}</div></div>
      <button class="btn small" data-undone="${q.id}" title="Put this quest back in the list">↺ Undo</button></div>`
      )
      .join("") || `<div class="empty">${done.size ? "No done quests match." : "No done quests yet."}</div>`;
}

function questDialog(id) {
  const q = P.qById.get(id);
  const pre = q.pre.map((p) => P.qById.get(p)?.name).filter(Boolean);
  const kindLabel = { hunt: "", quest: "", other: isEvent(q) ? " — from the event" : " — not known yet where to get this", unknown: " — not known yet where to find this" };
  const needs = q.need.length
    ? `<ul>${q.need
        .map((n) => {
          const k = P.needKind(n);
          const g = P.gatherOf(n);
          const icon = n.k === "item" ? itemIcon(n.id) : mobIcon(n.id);
          const where = [...(q.give.includes(n.id) ? [] : P.needMaps(n)?.keys() || g?.at || [])].slice(0, 3).map((m) => mapLink(m)).join(", ");
          const from = n.k === "item" ? P.mobSources(n.id).slice(0, 3).map((s) => thing("mob", s.mob, esc(mobName(s.mob)))).join(" / ") : "";
          const how = q.give.includes(n.id) ? "you get this when you accept the quest" : [from && `hunt ${from}`, g?.how && esc(g.how), n.k === "item" && rewardFrom(n.id)].filter(Boolean).join(", or ");
          return `<li>${thing(n.k, n.id, `${icon}${n.c}× ${esc(n.nm)}`)}<span class="muted">${how ? ` — ${how}` : kindLabel[k] || ""}${where ? ` <span class="at">📍 ${where}</span>` : ""}</span>${n.k === "item" ? priceTag(n.id, n.nm, n.c) : ""}</li>`;
        })
        .join("")}</ul>`
    : `<p class="muted">No items or monsters needed.</p>`;
  const rewards = [q.exp && `${fmt(q.exp)} EXP`, q.meso && `${fmt(q.meso)} mesos`, q.fame && `+${q.fame} fame`].filter(Boolean);
  const gets = q.get.filter(([, c]) => c > 0);
  const dlg = $("#questDlg");
  dlg.innerHTML = `<div class="dhead">${npcImg(q.npc)}<div><h3>${esc(q.name)}</h3><div class="muted">Lv ${q.lv} · ${esc(regionName(q.region))}${q.chain ? ` · part of “${esc(q.chain)}”` : ""}</div></div><button class="btn ghost" data-close>✕</button></div>
    <div class="dnpcs">
      <div>${npcImg(q.npc, "npcmini")}<div><b>Start</b> ${npcLink(q.npc, esc(q.npc || "—"))}<br><span class="muted">${npcWhere(q.npc)}</span></div></div>
      <div>${npcImg(q.end, "npcmini")}<div><b>Turn in</b> ${npcLink(q.end, esc(q.end || "—"))}<br><span class="muted">${npcWhere(q.end)}</span></div></div>
    </div>
    ${q.desc ? `<p class="muted">${esc(q.desc)}</p>` : ""}
    <b>Needs</b>${needs}
    ${pre.length ? `<b>Requires first</b><ul>${pre.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}
    ${rewards.length || gets.length ? `<b>Rewards</b><p>${esc(rewards.join(" · "))}</p>${gets.length ? `<div class="rwitems">${gets.map(itemPill).join("")}</div>` : ""}` : ""}
    <div class="row">${done.has(id) ? "" : `<label class="chip ${selected.has(id) ? "on" : ""}" data-toggle="${id}">${selected.has(id) ? "Selected" : "Select this quest"}</label>`}
    <label class="chip ${done.has(id) ? "on" : ""}" data-donetoggle="${id}">${done.has(id) ? "✔ Done" : "Mark as done"}</label></div>`;
  if (!dlg.open) dlg.showModal();
}

// ---- route page --------------------------------------------------------------
function renderRoute() {
  if (!routeDirty) return;
  routeDirty = false;
  const ids = [...selected];
  if (!ids.length) {
    $("#routeSummary").innerHTML = "";
    $("#routeRewards").innerHTML = "";
    $("#routeSkipped").innerHTML = "";
    $("#route").innerHTML = `<div class="empty panel">Select quests on the <a href="#quests">Pick quests</a> page first.</div>`;
    return;
  }
  const r = P.plan(ids, { level: state.level, levelMode: state.levelMode, start: state.start || null });
  const hunts = r.steps.reduce((n, s) => n + s.actions.filter((a) => a.t === "hunt" && a.list.some((h) => !h.gather)).length, 0);
  const regionsVisited = new Set(r.steps.map((s) => data.maps[s.map]?.r)).size;
  $("#routeSummary").innerHTML = [
    ["Quests", fmt(ids.length - r.skipped.length), `${r.skipped.length} could not be planned`, "var(--c-quests)"],
    ["Stops", fmt(r.steps.filter((s) => s.actions.some((a) => a.t !== "level")).length), `${regionsVisited} region(s)`, "var(--c-route)"],
    ["Map changes", fmt(r.totalMoves), "portals walked between stops", "var(--c-supplies)"],
    ["Hunting trips", fmt(hunts), "every trip covers all active quests", "var(--c-kills)"],
  ]
    .map(([k, v, s, c]) => `<div class="tile" style="--tc:${c}"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`)
    .join("");
  const skippedIds = new Set(r.skipped.map((x) => x.id));
  const rw = rewardTotals(ids.filter((id) => !skippedIds.has(id)));
  $("#routeRewards").innerHTML = `<div class="panel rewards"><h3>🏆 Rewards for this route</h3><div class="rwline big">${rewardLine(rw)}</div>${
    rw.items.size
      ? `<div class="rwitems">${[...rw.items]
          .sort((a, b) => (data.items[a[0]] || "").localeCompare(data.items[b[0]] || ""))
          .map(itemPill)
          .join("")}</div>`
      : ""
  }</div>`;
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
      const via = s.path && s.path.length > 2 ? s.path.slice(1, -1) : [];
      const viaShown = via.length > 8 ? [...via.slice(0, 4), null, ...via.slice(-3)] : via;
      const npcsHere = new Set();
      const acts = s.actions
        .map((a) => {
          if (a.t === "level") return `<div class="act"><span class="ico">⬆️</span><span class="verb">Level</span> reach level ${a.lv} for the next quests</div>`;
          if (a.t === "accept" || a.t === "turnin") {
            const q = P.qById.get(a.q);
            const who = a.t === "accept" ? q.npc : q.end;
            if (who) npcsHere.add(who);
            return `<div class="act ${a.t}"><span class="ico">${a.t === "accept" ? "❗" : "✅"}</span><span class="verb">${a.t === "accept" ? "Accept" : "Turn in"}</span>${qa(a.q)} <span class="muted">${a.t === "accept" ? "from" : "to"} ${npcLink(who, esc(who || "—"))}</span>${a.t === "turnin" ? `<button class="btn small ghost" data-done="${a.q}" title="Mark this quest as done: it leaves the route">✔ Quest done</button>` : ""}</div>`;
          }
          // Merge hunts: kills of the same monster count once; items add up.
          const kills = new Map(), items = new Map(), gather = new Map();
          for (const h of a.list) {
            if (h.gather) gather.set(h.need.id, { c: (gather.get(h.need.id)?.c || 0) + h.need.c, need: h.need, objs: h.objs });
            else if (h.need.k === "mob") kills.set(h.need.id, Math.max(kills.get(h.need.id) || 0, h.need.c));
            else items.set(h.need.id, { c: (items.get(h.need.id)?.c || 0) + h.need.c, nm: h.need.nm, mobs: h.mobs });
          }
          const pills = [
            ...[...kills].map(([id, c]) => thing("mob", id, `${mobIcon(id)}${c}× ${esc(data.mobs[id]?.name || id)}`, "pill")),
            ...[...items].map(([id, e]) => `${thing("item", id, `${itemIcon(id)}${e.c}× ${esc(e.nm)}`, "pill")} <small class="muted">from ${e.mobs.map((x) => thing("mob", x, esc(mobName(x)))).join(" / ")}</small>`),
          ];
          const forQuests = (list) => {
            const n = new Set(list.map((h) => h.q)).size;
            return `<span class="muted">for ${n} quest${n > 1 ? "s" : ""}</span>`;
          };
          const gathers = [...gather].map(([id, e]) => {
            const more = [...P.needMaps(e.need).keys()].filter((x) => x !== s.map).slice(0, 3);
            return `<div class="act gather"><span class="ico">🌿</span><span class="verb">Collect</span>${thing("item", id, `${itemIcon(id)}${e.c}× ${esc(e.need.nm)}`, "pill")} <span class="muted">${esc(P.gatherOf(e.need).how)}${e.objs ? ` · ${e.objs} on this map` : ""}${more.length ? ` · more on ${more.map((x) => mapLink(x)).join(", ")}` : ""}</span></div>`;
          });
          const hunt = pills.length
            ? `<div class="act hunt"><span class="ico">⚔️</span><span class="verb">Hunt</span>${pills.join(" ")} ${forQuests(a.list.filter((h) => !h.gather))}</div>`
            : "";
          return hunt + gathers.join("");
        })
        .join("");
      const faces = [...npcsHere].map(ctxRef.npcFace).join("");
      // A stop is identified by its map and what you do there, so "done" survives re-planning.
      const key = `${s.map}:${s.actions.map((a) => (a.q ? a.t + a.q : a.t === "hunt" ? "h" + a.list.map((h) => h.q).join(",") : a.t)).join("|")}`;
      const isDone = stepsDone.has(key);
      return `<li class="stop ${isDone ? "sdone" : ""}" data-key="${esc(key)}"><div>
        <div class="smap"><b>${mapLink(s.map, undefined, [...npcsHere], via.length ? via[via.length - 1] : s.path?.[0])}</b><span class="street">${esc(m?.s || "")} · ${esc(regionName(m?.r))}</span>
          ${s.travel ? `<span class="travel ${far ? "far" : ""}">${s.travel} map${s.travel > 1 ? "s" : ""} away</span>` : ""}</div>
        ${faces ? `<div class="faces">${faces}</div>` : ""}
        <div class="acts">${acts}</div>
        ${via.length ? `<div class="pathline">via ${viaShown.map((v) => (v ? mapLink(v) : "…")).join(" → ")}</div>` : ""}
      </div><div class="sright"><button class="btn small stepdone" data-stepdone title="${isDone ? "Open this step again" : "Collapse this step"}">${isDone ? "↺ Undo" : "✔ Done"}</button>
        <span class="stopmap" ${mapAttrs(s.map, [...npcsHere], via.length ? via[via.length - 1] : s.path?.[0])} title="Open the map">${ctxRef.mapView(s.map, { fit: { w: 170, h: 120 }, min: 0.5, max: 2, hl: [...npcsHere], small: true })}</span></div></li>`;
    })
    .join("");
}

// ---- supplies page -----------------------------------------------------------
function renderSupplies() {
  const req = P.requirements([...selected]);
  const srcText = (e) => {
    if (e.quests.every((id) => P.qById.get(id).give.includes(e.id))) return "You get this when you accept the quest";
    if (e.kind === "other" && !e.gather) return e.quests.every((id) => isEvent(P.qById.get(id))) ? "From the event" : "Not known yet where to get this";
    const mobs = e.sources.map((s) => `${thing("mob", s.mob, esc(mobName(s.mob)))}${s.p === null ? "" : ` (${(s.p * 100).toFixed(s.p < 0.01 ? 2 : 1)}%)`}`).join(", ");
    if (e.kind !== "hunt") {
      const reward = rewardFrom(e.id);
      return [e.gather && `<span class="gather">${esc(e.gather.how)}</span><br>At: ${e.gather.at.map((m) => mapLink(m)).join(", ")}`, reward && `<span class="gather">${reward}</span>`].filter(Boolean).join("<br>");
    }
    const maps = e.maps.map((m) => mapLink(m.map)).join(", ");
    const from = [mobs, e.gather?.how && `<span class="gather">${esc(e.gather.how)}</span>`].filter(Boolean).join("<br>");
    return `${from}${maps ? `<br>Best maps: ${maps}` : ""}`;
  };
  $("#itemTable").innerHTML = req.items.length
    ? `<tr><th>Item</th><th style="text-align:right">Total</th><th>Where</th></tr>` +
      req.items
        .map((e) => `<tr><td>${thing("item", e.id, `${itemIcon(e.id)}${esc(e.name)}`)}<div class="src">${e.quests.length} quest${e.quests.length > 1 ? "s" : ""}</div></td><td class="n">${fmt(e.total)}</td><td class="src">${srcText(e)}${priceTag(e.id, e.name, e.total)}</td></tr>`)
        .join("")
    : `<tr><td class="muted">No items needed.</td></tr>`;
  const priced = req.items.map((e) => ({ e, p: priceOf(prices, world(), e.id, e.name) })).filter((x) => x.p);
  $("#priceBar").hidden = !prices;
  if (prices) {
    const sum = priced.reduce((n, { e, p }) => n + p.each * e.total, 0);
    $("#priceBar").innerHTML = `💰 ${
      priced.length ? `Buying the ${priced.length} item${priced.length > 1 ? "s" : ""} with a price: <b>~${meso(sum)} mesos</b>` : "None of these items has a usual price"
    } <span class="wsel">${Object.entries(WORLDS).map(([w, n]) => `<button class="chip ${w === world() ? "on" : ""}" data-world="${w}">${n}</button>`).join("")}</span>
      <span class="muted small">Usual Free Market prices from <a href="https://cozy.markets" target="_blank" rel="noopener">Cozy Markets</a>${prices.updated_at ? `, ${new Date(prices.updated_at).toLocaleString()}` : ""}</span>`;
  }
  $("#killTable").innerHTML = req.kills.length
    ? `<tr><th>Monster</th><th style="text-align:right">Kills</th><th>Where</th></tr>` +
      req.kills
        .map((e) => `<tr><td>${thing("mob", e.id, `${mobIcon(e.id)}${esc(e.name)}`)} <span class="muted">Lv ${data.mobs[e.id]?.level ?? "?"}</span><div class="src">${e.quests.length} quest${e.quests.length > 1 ? "s" : ""}${e.quests.length > 1 ? ` · ${fmt(e.sum)} if done one by one` : ""}</div></td><td class="n">${fmt(e.max)}</td><td class="src">${e.maps.map((m) => mapLink(m.map)).join(", ") || "Unknown"}</td></tr>`)
        .join("")
    : `<tr><td class="muted">No monsters to hunt.</td></tr>`;
}

// ---- navigation --------------------------------------------------------------
let here, scan;
function show(hash) {
  let [page, arg] = hash.split("/");
  if (!PAGES.includes(page)) page = "quests";
  document.querySelectorAll(".page").forEach((p) => p.classList.toggle("on", p.id === `page-${page}`));
  $("#dcHead").classList.toggle("on", page === "quests");
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.dataset.page === page));
  if (page === "route") renderRoute();
  if (page === "supplies") renderSupplies();
  if (page === "here") here.open(arg);
  window.scrollTo({ top: 0 });
}

function setLevel(v) {
  state.level = Math.min(200, Math.max(1, Math.floor(Number(v)) || 1));
  $("#myLevel").value = state.level;
  save();
  routeDirty = true;
  selectionChanged();
}

// Called when something outside the quest page changed the selection.
function selectionChanged() {
  renderQuests();
  if (location.hash.startsWith("#route")) renderRoute();
  if (location.hash.startsWith("#here")) here.render();
}

// ---- boot --------------------------------------------------------------------
async function boot() {
  // Already asked for in the head of index.html; the fetch here is for an older index.html still in the browser.
  const read = async (file) => (await (window.early?.[file] || fetch(file, { cache: "no-cache" }))).json();
  const dcMapsLoad = read("data/maps.json").catch(() => ({ marks: {}, maps: {} })); // without it the maps are Quester's own
  const dcItemsLoad = read("data/items.json").catch(() => ({ icons: {}, items: {} })); // without it the item windows have no stats
  data = await read("data/quester.json");
  data.quests = openQuests(data);
  P = createPlanner(data);
  regionName = (r) => data.regions[r] || r || "Other";
  $("#dataInfo").textContent = `${data.quests.length} quests · data updated ${new Date(data.updated).toLocaleString()}`;

  // Drop stale ids from older data.
  for (const id of [...selected]) if (!P.qById.has(id) || done.has(id)) selected.delete(id);
  for (const id of [...done]) if (!P.qById.has(id)) done.delete(id);
  reopenHidden();

  const ctx = {
    data, dcMaps: await dcMapsLoad, dcItems: await dcItemsLoad, P, state, selected, done, save, setSel, setDone, setLevel, selectionChanged, esc, fmt, $,
    npcImg, npcMap, npcLink, thing, mobIcon, itemIcon, mapLink, mapAttrs, mapName, minimap, regionName, isEvent, isRepeat, questTags,
    showQuest: questDialog, priceTag, priceText, rewardFrom,
  };
  ctxRef = ctx;
  Object.assign(ctx, { syncData, applySynced });
  initSide(ctx);
  initMapView(ctx);
  initMapTip(ctx);
  initItems(ctx);
  here = initHere(ctx);
  scan = initScan(ctx);
  initProfile(ctx);
  initWelcome(ctx);
  initDamageCheck(ctx);
  initAccount(ctx);
  initFeedback(ctx);
  initFooter(ctx);
  initDcHead(ctx);

  // Prices come from another site: the page does not wait for them.
  loadPrices().then((d) => {
    prices = d;
    if (location.hash.startsWith("#supplies")) renderSupplies();
  });
  $("#priceBar").addEventListener("click", (e) => {
    const w = e.target.closest("[data-world]")?.dataset.world;
    if (!w) return;
    state.world = w;
    save();
    renderSupplies();
  });

  // Filters
  $("#search").value = state.search;
  $("#lvMin").value = state.lvMin;
  $("#lvMax").value = state.lvMax;
  $("#sortBy").value = state.sortBy;
  for (const [el, key] of [["#chipEvents", "showEvents"], ["#chipRepeat", "showRepeat"], ["#chipSelected", "onlySelected"], ["#chipFit", "fitLevel"]]) {
    $(el).classList.toggle("on", !!state[key]);
    $(el).addEventListener("click", () => {
      state[key] = !state[key];
      $(el).classList.toggle("on", state[key]);
      save();
      renderQuests();
    });
  }
  $("#myLevel").value = state.level;
  $("#levelMode").value = state.levelMode;
  $("#howto").hidden = !!state.hideHowto;
  $("#hideHowto").onclick = () => {
    state.hideHowto = true;
    $("#howto").hidden = true;
    save();
  };
  const towns = Object.entries(data.maps)
    .filter(([, m]) => m.t && ["MapleIsland", "VictoriaIsland", "Ossyria"].includes(m.r) && !CLOSED.includes(m.r) && !/shop|store|house|surgery|salon|skin|hotel|<|department/i.test(m.n))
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
  $("#sortBy").addEventListener("change", (e) => {
    state.sortBy = e.target.value;
    save();
    renderQuests();
  });
  $("#regionChips").addEventListener("click", (e) => {
    const r = e.target.closest("[data-region]")?.dataset.region;
    if (!r) return;
    state.regions = state.regions.includes(r) ? state.regions.filter((x) => x !== r) : [...state.regions, r];
    save();
    renderQuests();
  });

  $("#selVisible").onclick = () => (setSel(visibleQuests().map((q) => q.id), true), renderQuests());
  $("#unselVisible").onclick = () => (setSel(visibleQuests().map((q) => q.id), false), renderQuests());
  $("#selAll").onclick = () => (setSel(data.quests.filter((q) => !isEvent(q) && !isRepeat(q)).map((q) => q.id), true), renderQuests());
  const clearSelection = () => {
    if (selected.size && !confirm(`Clear all ${selected.size} selected quests?`)) return;
    setSel([...selected], false);
    selectionChanged();
  };
  $("#selNone").onclick = clearSelection;
  $("#clearSel").onclick = clearSelection;
  $("#doneSel").onclick = markSelectionDone;

  $("#qlist").addEventListener("click", (e) => {
    if (e.target.closest(".mapref")) return; // map links navigate, they don't tick the quest
    const info = e.target.closest("[data-info]");
    if (info) {
      e.preventDefault();
      return questDialog(info.dataset.info);
    }
    const dn = e.target.closest("[data-done]");
    if (dn) {
      e.preventDefault();
      setDone([dn.dataset.done], true);
      return renderQuests();
    }
    const fold = e.target.closest("[data-fold]");
    if (fold) {
      e.preventDefault();
      return setFold([fold.dataset.fold], !isShut(fold.dataset.fold));
    }
    const foldAll = e.target.closest("[data-foldall]");
    if (foldAll) {
      e.preventDefault();
      return setFold([...lastGroups.keys()], foldAll.dataset.foldall === "1");
    }
    const grp = e.target.closest("[data-grp]");
    if (grp) {
      setSel(lastGroups.get(grp.dataset.grp) || [], grp.dataset.v === "1");
      return renderQuests();
    }
    const card = e.target.closest(".q");
    if (!card || e.target.tagName !== "INPUT") return;
    setSel([card.dataset.id], e.target.checked);
    card.classList.toggle("on", e.target.checked);
  });
  document.addEventListener("click", (e) => {
    const sd = e.target.closest("#route [data-stepdone]");
    if (sd) {
      const li = sd.closest(".stop");
      const key = li.dataset.key;
      const on = !stepsDone.has(key);
      on ? stepsDone.add(key) : stepsDone.delete(key);
      if (stepsDone.size > 2000) stepsDone.delete(stepsDone.values().next().value);
      save();
      li.classList.toggle("sdone", on);
      sd.textContent = on ? "↺ Undo" : "✔ Done";
      sd.title = on ? "Open this step again" : "Collapse this step";
      return;
    }
    const info = e.target.closest("#page-route [data-info], #page-here [data-info], #page-supplies [data-info], #questDlg [data-info], #itemDlg [data-info], #scanPanel [data-info]");
    if (info) {
      e.preventDefault();
      questDialog(info.dataset.info);
    }
    const dn = e.target.closest("#page-route [data-done]");
    if (dn) {
      setDone([dn.dataset.done], true);
      renderQuests();
      renderRoute();
    }
  });
  $("#settingsBtn").onclick = () => {
    $("#setSearch").value = "";
    renderSettings();
    $("#settingsDlg").showModal();
  };
  $("#setSearch").addEventListener("input", renderSettings);
  $("#settingsDlg").addEventListener("click", (e) => {
    const dlg = $("#settingsDlg");
    if (e.target === dlg || e.target.closest("[data-close]")) return dlg.close();
    const un = e.target.closest("[data-undone]");
    if (!un) return;
    setDone([un.dataset.undone], false);
    selectionChanged();
  });
  $("#questDlg").addEventListener("click", (e) => {
    const dlg = $("#questDlg");
    if (e.target === dlg || e.target.closest("[data-close]")) dlg.close();
    const dt = e.target.closest("[data-donetoggle]");
    if (dt) {
      setDone([dt.dataset.donetoggle], !done.has(dt.dataset.donetoggle));
      dlg.close();
      selectionChanged();
    }
    const tog = e.target.closest("[data-toggle]");
    if (tog) {
      const id = tog.dataset.toggle;
      setSel([id], !selected.has(id));
      dlg.close();
      selectionChanged();
    }
  });

  $("#myLevel").addEventListener("change", (e) => setLevel(e.target.value));
  const routeOpt = (id, key) =>
    $(id).addEventListener("change", (e) => {
      state[key] = e.target.value;
      save();
      routeDirty = true;
      renderRoute();
    });
  routeOpt("#levelMode", "levelMode");
  routeOpt("#startMap", "start");

  ctx.startWelcome();
  renderQuests();
  window.addEventListener("hashchange", () => show(location.hash.slice(1)));
  show(location.hash.slice(1));
}

boot().catch((e) => {
  console.error(e);
  $("#qlist").innerHTML = `<div class="empty">Could not load quest data. ${esc(e.message)}</div>`;
});
