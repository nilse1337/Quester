// "My Profile" (menu under your Discord name) with "Sync quests": enter your level and job,
// tick what is in your quest log (by hand, from screenshots or by sharing the game window),
// and every other quest up to your level is marked as done.
import { createMatcher, norm } from "./ocr-match.js";
import { cropBox, prepare, readBeside, readPicture } from "./capture.js";
import { canPopup, closePopup, drawPopup, openPopup, popupOpen } from "./popup.js";
import { JOBS, findStep, forJob, inventory, isRecurring, stepsOf } from "./inventory.js";
import { PIC, initTutorial } from "./tutorial.js";

const AUTO_MS = 1200;
// The tabs of the quest log, in the order of the game: [name, where its quests are kept in the profile]
const TABS = { available: ["Available", "available"], progress: ["In Progress", "log"], completed: ["Completed", "completed"] };
const REGIONS = ["MapleIsland", "VictoriaIsland", "Ossyria", "Other", "Event"];

export function initProfile(ctx) {
  const { data, P, state, selected, done, save, setSel, setDone, setLevel, esc, $, npcImg } = ctx;
  const matcher = createMatcher(data.quests);
  const dlg = $("#profileDlg");
  initTutorial(ctx);
  const steps = stepsOf(data.quests);
  const plural = (n, w = "quest") => `${n} ${w}${n === 1 ? "" : "s"}`;

  let view = "home"; // home | sync | result
  let result = null; // {counts, prev, saved}
  let search = "";
  let share = null; // {stream, timer, lastSig, crop}
  let reading = Promise.resolve(); // pictures are read one at a time
  let queued = 0;
  let batch = 0; // goes up on reset, so pictures from before it are ignored

  const prof = () => (state.profile ||= { job: "", log: [], syncedAt: 0, at: 0 });
  // The tab you scan or tick now, and the quests recorded for a tab.
  const tab = () => state.profile?.tab || "progress";
  const ticks = (t = tab()) => (state.profile?.[TABS[t][1]] || []).filter((id) => P.qById.has(id));
  const setTicks = (ids, t = tab()) => saveProfile({ [TABS[t][1]]: [...new Set(ids)] });
  const logIds = () => ticks("progress");
  // Every tick is saved straight away, so a half-finished sync is not lost either.
  function saveProfile(change) {
    Object.assign(prof(), change, { at: Date.now() });
    save();
  }
  // Names read from the game that can be several quests, until enough of those are ticked.
  // [{key, title, ids, n: how often the name was in one picture, tab}]
  const dismissed = new Set();
  const questions = () => (state.profile?.ask || []).filter((a) => a.ids.filter((id) => ticks(a.tab || "progress").includes(id)).length < a.n && a.ids.some((id) => P.qById.has(id)));
  const statuses = () => inventory(data.quests, { level: state.level, job: state.profile?.job, log: logIds(), available: ticks("available"), completed: ticks("completed").length || tab() === "completed" ? ticks("completed") : null });
  // As many as the game lists: the steps of a chain are one quest there.
  const recorded = (t = tab()) => new Set(ticks(t).map((id) => P.qById.get(id).chain || id)).size + questions().filter((a) => (a.tab || "progress") === t).length;
  let at = 0; // the step of Sync quests in view: one at a time (Niels, 29 Dec 2026)
  let last = null; // the quest recorded last: {q, title}
  let said = ["", ""]; // the line in the pop-up: [class, text]

  // ---- views ----
  function render() {
    if (view === "sync") return renderSync();
    dlg.classList.remove("wide");
    const u = ctx.accountUser?.() || { name: "My Profile" };
    const p = state.profile;
    const head = `<div class="sethead"><h3 class="pf-name">${u.avatar ? `<img alt="" src="${esc(u.avatar)}">` : "👤"} ${esc(u.name)}</h3><button class="btn ghost" data-close title="Close">✕</button></div>`;
    if (view === "result") {
      const c = result.counts;
      dlg.innerHTML = `${head}<div class="pf-result"><b>✔ Your quests are synced</b>
        <ul><li><b>${c.complete}</b> marked as complete</li><li><b>${c.log}</b> in your quest log, added to your selection</li><li><b>${c.open}</b> still open${c.level ? ` (${c.level} above level ${state.level})` : ""}</li></ul>
        <div class="note" role="status">${
          !ctx.loggedIn()
            ? "Saved in this browser only. Log in with Discord to keep it for good and on every device."
            : result.saved === null ? "Saving to your Discord account…" : result.saved ? "Saved to your Discord account. You don't have to do this again." : "Saved in this browser, but your Discord account could not be reached. Quester tries again by itself."
        }</div></div>
        <div class="row">${ctx.loggedIn() ? "" : `<button class="btn discord" data-pf="login">Log in with Discord</button>`}<button class="btn ${ctx.loggedIn() ? "primary" : ""}" data-close>Done</button><button class="btn" data-pf="undo">↺ Undo this sync</button></div>`;
      return;
    }
    dlg.innerHTML = `${head}
      <div class="pf-tiles"><div><small>Level</small><b>${state.level}</b></div><div><small>Job</small><b>${esc(p?.job || "Not set")}</b></div><div><small>Quests done</small><b>${done.size}</b></div></div>
      ${ctx.dcCard()}
      <div class="note">${p?.syncedAt ? `Quests last synced on ${new Date(p.syncedAt).toLocaleDateString()}. Your progress is saved to your Discord account.` : "Already playing? Tell Quester which quests are in your quest log, and it marks everything you have finished."}</div>
      <div class="row"><button class="btn primary" data-pf="sync">📋 Sync quests</button></div>`;
  }

  const fromDc = () => {
    const c = ctx.dcCharacter();
    return c ? `Taken over from <b>${esc(c.name)}</b> on Damage Check. Change it here if it is not right.` : "";
  };
  function renderSync() {
    dlg.classList.add("wide");
    const opt = (j) => `<option ${state.profile?.job === j ? "selected" : ""}>${esc(j)}</option>`;
    const classes = [...new Set(Object.values(JOBS))];
    dlg.innerHTML = `<div class="sethead"><h3>📋 Sync quests</h3><button class="btn ghost" data-close title="Close">✕</button></div>
      <div class="pf-at" role="status"></div>
      <div class="pf-step"><b tabindex="-1"><i>1</i> Fill in your character</b>
        <div class="row"><label class="field">Level <input id="pfLevel" type="number" min="1" max="200" value="${state.level}"></label>
        <label class="field">Job <select id="pfJob"><option value="">Choose your job</option>${classes
          .map((c) => (c === "Beginner" ? opt(c) : `<optgroup label="${c}">${Object.keys(JOBS).filter((j) => JOBS[j] === c).map(opt).join("")}</optgroup>`))
          .join("")}</select></label></div><div class="note" id="pfFrom">${fromDc()}</div></div>
      <div class="pf-step"><b tabindex="-1"><i>2</i> Pick the shortest list in your quest log</b>
        <div class="row" id="pfTabs"></div><div class="note" id="pfTabNote"></div><div class="tpic" aria-hidden="true">${PIC.log}</div></div>
      <div class="pf-step"><b tabindex="-1"><i>3</i> How do you want to enter your quests?</b> <button class="btn small pf-reset" data-tut="shots">❓ Show me how</button>
        <ul class="note"><li>Open the <b data-tabname></b> tab in the game</li></ul>
        <div class="pf-ways"><button class="btn" data-pf="files">🖼️ Add screenshots <small>or paste with Ctrl+V</small></button><button class="btn" data-pf="share"></button><button class="btn" data-pf="hand">✋ Select every quest by hand <small>search and tick</small></button>
          <input id="pfFiles" type="file" accept="image/*" multiple hidden></div>
        <div id="pfShare" hidden><div class="scan-stage" id="pfStage"><video id="pfVideo" muted playsinline></video><div class="scan-crop" id="pfCrop" hidden></div></div>
          <div class="row"><button class="btn primary" data-pf="resume" hidden>▶ Continue reading</button><button class="btn" data-pf="popup" hidden>Show the pop-up over the game</button></div>
          <ul class="note"><li>Scroll slowly through your quest log</li><li>At the end, press <b>Stop sharing</b></li><li>Misses quests? Drag a box over the names above</li></ul></div></div>
      <div class="pf-step"><b tabindex="-1"><i>4</i> Tick every quest on the <span data-tabname></span> tab</b> <button class="btn small pf-reset" data-tut="hand">❓ Show me how</button> <button class="btn small" data-pf="reset" title="Untick every quest and start over">↺ Reset ticks</button>
        <ul class="note" id="pfHow"></ul>
        <div class="search"><span>🔍</span><input id="pfSearch" type="search" placeholder="Search quest or NPC…" autocomplete="off" value="${esc(search)}"></div>
        <div class="muted small" id="pfFor"></div>
        <div id="pfList"></div></div>
      <div class="note" id="pfStatus" role="status"></div>
      <div class="pf-foot"><button class="btn" data-pf="back">← Back</button><span id="pfSum"></span><button class="btn primary" data-pf="next">Next →</button><button class="btn primary" data-pf="apply">✔ I've ticked all quests</button></div>`;
    const video = $("#pfVideo");
    const crop = cropBox({ stage: $("#pfStage"), video, box: $("#pfCrop"), active: () => share, onChange: () => share && (share.lastSig = null) });
    if (share) {
      share.crop = crop;
      video.srcObject = share.stream;
      video.play().catch(() => {});
    }
    showShare();
    renderList();
  }

  function showStep(to = at) {
    const all = [...dlg.querySelectorAll(".pf-step")], moved = to !== at;
    at = to;
    all.forEach((el, i) => (el.hidden = i !== at));
    dlg.querySelector(".pf-at").innerHTML = `Step ${at + 1} of ${all.length}<span aria-hidden="true">${all.map((_, i) => `<i class="${i <= at ? "on" : ""}"></i>`).join("")}</span>`;
    const btn = (a) => dlg.querySelector(`[data-pf="${a}"]`), end = at === all.length - 1;
    btn("back").hidden = !at;
    btn("next").hidden = end;
    btn("apply").hidden = !end;
    btn("next").disabled = !state.profile?.job;
    $("#pfSum").hidden = !end && !!state.profile?.job;
    $("#pfStatus").hidden = at < 2;
    if (!moved) return;
    dlg.scrollTop = 0;
    all[at].querySelector("b").focus();
  }

  // What the chosen tab means for the quests you don't tick.
  const REST = {
    progress: ["Quests you are doing now.", "Several steps? Tick only the one you are on", "Quests you don't tick are <b>marked as done</b>, up to your level"],
    completed: ["Best with few finished quests.", "Tick what you have finished", "Quests you don't tick <b>stay open</b>"],
    available: ["Best with many finished quests. Do <b>In Progress</b> too.", "Tick what you can still start", "Quests on neither tab are <b>marked as done</b>, up to your level"],
  };
  const tabButtons = (short) => Object.keys(TABS).map((t) => `<button class="${t === tab() ? "btn primary on" : "btn"}" aria-pressed="${t === tab()}" data-tab="${t}">${TABS[t][0]}${!short && recorded(t) ? ` · ${recorded(t)}` : ""}</button>`).join("");
  function renderTabs() {
    const [note, ...how] = REST[tab()];
    $("#pfTabs").innerHTML = tabButtons();
    $("#pfTabNote").innerHTML = note;
    $("#pfHow").innerHTML = how.map((x) => `<li>${x}</li>`).join("");
    for (const el of dlg.querySelectorAll("[data-tabname]")) el.textContent = TABS[tab()][0];
  }
  // One question at a time, with the steps to choose from; also in the pop-up.
  const pickButtons = (a, short) =>
    a.ids.map((id) => P.qById.get(id)).filter((q) => q && !ticks(a.tab || "progress").includes(q.id))
      .map((q) => `<button class="btn small" data-pick="${q.id}" data-for="${a.tab || "progress"}">${steps.has(q.id) ? short ? `<i>${steps.get(q.id).n}</i> ` : `Step ${steps.get(q.id).n}: ` : ""}${esc(q.name)}${task(q) ? `${short ? " " : ""}<small>${esc(task(q))}</small>` : ""}</button>`).join("");
  const say = (cls, text) => {
    said = [cls, text];
    popup();
  };
  function popup() {
    if (!popupOpen()) return;
    const n = recorded(), asks = questions(), a = asks[0], step = last?.q && steps.get(last.q.id);
    const line = said[1] && (!a || said[0]) ? `<div class="say ${said[0]}" role="status">${said[1]}</div>` : "";
    const head = (npc, title, sub, more = "") => `<div class="head">${npc ? npcImg(npc, "npc") : ""}<div><b>${esc(title)}</b>${sub}</div>${more}</div>`;
    drawPopup(`<div class="bar" title="Quests recorded"><b>${n}</b><span>quest${n === 1 ? "" : "s"}</span>${tabButtons(true)}</div>${line}
      ${a ? `${head(P.qById.get(a.ids.find((id) => P.qById.has(id))).npc, a.title, "Which step are you on?", `${asks.length > 1 ? `<small>+${asks.length - 1} more</small>` : ""}<button data-unask="${esc(a.key)}" title="Not in my quest log" aria-label="Not in my quest log">✕</button>`)}
      <div class="steps ${a.ids.length > 6 ? "two" : ""}">${pickButtons(a, true)}</div>`
      : last ? head(last.q?.npc, last.title, step && !last.open && tab() !== "completed" ? `<small>Step ${step.n}: ${esc(last.q.name)}</small>` : "<small>Recorded</small>") : ""}`);
  }

  const NOTE = { available: "you can start it", open: "stays open", chain: "stays open: a quest before it isn't finished", recurring: "stays open unless ticked", hidden: "stays open: you can do it again when your pet turned into a doll" };
  // What the quest asks for, to compare with the quest log in the game.
  const task = (q) => (q.need.length ? `${q.need.slice(0, 2).map((n) => `${n.c}× ${n.nm}`).join(", ")}${q.need.length > 2 ? "…" : ""}` : q.end ? `Talk to ${q.end}` : "");
  function row(q, st) {
    const s = st.get(q.id), step = steps.get(q.id);
    const on = ticks().includes(q.id);
    return `<label class="pf-row ${on ? "on" : ""}"><input type="checkbox" data-log="${q.id}" ${on ? "checked" : ""}>${npcImg(q.npc, "npcmini")}
      <span><span class="qname">${esc(q.name)}</span><small class="muted">${esc(q.npc || "No NPC")}${s === "log" ? " · in your quest log" : NOTE[s] ? ` · ${NOTE[s]}` : ""}</small>${step ? `<small class="pf-where"><b>Step ${step.n} of ${step.of}</b> of “${esc(q.chain)}”${task(q) ? `: ${esc(task(q))}` : ""}</small>` : ""}</span><span class="lv">Lv ${q.lv}</span></label>`;
  }
  function renderList() {
    renderTabs();
    popup();
    const st = statuses(), mine = new Set(ticks());
    const s = search.trim().toLowerCase();
    const shown = data.quests
      .filter((q) => (mine.has(q.id) || forJob(q, state.profile?.job)) && (!s || `${q.name} ${q.chain || ""} ${q.npc}`.toLowerCase().includes(s)))
      .sort((a, b) => Math.max(1, a.lv) - Math.max(1, b.lv) || (a.chain || a.name).localeCompare(b.chain || b.name) || (steps.get(a.id)?.n || 0) - (steps.get(b.id)?.n || 0));
    const main = shown.filter((q) => mine.has(q.id) || (!isRecurring(q) && q.lv <= state.level));
    const recurring = shown.filter((q) => isRecurring(q) && !mine.has(q.id) && q.lv <= state.level);
    // Keep opened groups open and the scroll position while ticking.
    const opened = new Set([...dlg.querySelectorAll("#pfList details[open]")].map((d) => d.dataset.k));
    const top = $("#pfList .pf-scroll")?.scrollTop || 0;
    const fold = (k, title, list) =>
      list.length ? `<details data-k="${k}" ${s || opened.has(k) ? "open" : ""}><summary>${title} <span class="muted">${list.length}</span></summary>${list.map((q) => row(q, st)).join("")}</details>` : "";
    const groups = REGIONS.map((r) => [r, main.filter((q) => q.region === r)]).filter(([, l]) => l.length);
    const ticked = data.quests.filter((q) => mine.has(q.id));
    const asks = questions()
      .map(
        (a) => `<div class="pf-ask"><div><b>${esc(a.title)}</b> Which step are you on? <button class="btn ghost small" data-unask="${esc(a.key)}" title="Not in my quest log">✕</button><small>Click the quest in the game and pick the same task.</small></div>
        ${pickButtons(a)}</div>`
      )
      .join("");
    $("#pfList").innerHTML = `${asks}${ticked.length ? `<div class="pf-ticked">${ticked.map((q) => `<button class="btn small" data-unlog="${q.id}" title="Untick">${esc(q.name)} ✕</button>`).join("")}</div>` : ""}<div class="pf-scroll">${
      groups.map(([r, l]) => `<div class="pf-group">${esc(ctx.regionName(r))} <span class="muted">${l.length}</span></div>${l.map((q) => row(q, st)).join("")}`).join("") +
        fold("recurring", "Daily, weekly and event quests", recurring) || `<div class="empty">No quests found.</div>`
    }</div>`;
    $("#pfList .pf-scroll").scrollTop = top;
    $("#pfFor").textContent = `Only quests for level ${state.level}${state.profile?.job ? ` · ${state.profile.job}` : ""}`;
    const c = count(st);
    $("#pfSum").innerHTML = state.profile?.job ? `<b>${c.log}</b> in progress · <b>${c.complete}</b> will be marked complete · <b>${c.open}</b> stay open` : "Choose your job first.";
    if (state.profile?.job && asks) $("#pfSum").textContent = "First choose your step, above the list.";
    dlg.querySelector('[data-pf="reset"]').disabled = !ticks().length && !asks;
    dlg.querySelector('[data-pf="apply"]').disabled = !state.profile?.job || !!asks;
    showStep();
  }
  function count(st) {
    const c = { log: 0, available: 0, open: 0, complete: 0, level: 0, chain: 0, recurring: 0, hidden: 0, job: 0 };
    for (const s of st.values()) c[s]++;
    c.open += c.level + c.chain + c.available;
    return c;
  }

  // ---- reading pictures ----
  const status = (html) => {
    const el = $("#pfStatus");
    if (el) el.innerHTML = html;
  };
  function useResult(char) {
    const msg = [];
    if (char.level && char.level !== state.level) {
      setLevel(char.level);
      $("#pfLevel").value = state.level;
    }
    if (char.job && char.job !== state.profile?.job) {
      saveProfile({ job: char.job });
      $("#pfJob").value = char.job;
    }
    if (char.job) msg.push(`Found ${esc(char.job)}${char.level ? `, level ${char.level} (please check)` : ""}.`);
    if (char.tab && char.tab !== tab()) {
      if (char.job || char.level) renderList();
      say("bad", `Open the <b>${TABS[tab()][0]}</b> tab in the game. Now open: ${TABS[char.tab][0]}.`);
      msg.push(`The <b>${TABS[char.tab][0]}</b> tab is open, so no quests were ticked. Open <b>${TABS[tab()][0]}</b>.`);
      return msg.join(" ");
    }

    const log = new Set(ticks()), finished = ticks("completed");
    let added = 0, seen = 0;
    const high = new Set(), times = new Map();
    let ask = [...(prof().ask || [])];
    for (const m of matcher.matchText(char.lines.join("\n"))) {
      const quests = m.ids.map((id) => P.qById.get(id)).filter((q) => forJob(q, state.profile?.job));
      let fits = quests.filter((q) => q.lv <= state.level);
      if (quests.length) seen++;
      // What another tab already proved is left out of the question.
      if (tab() !== "completed" && fits.length > 1 && finished.length) fits = fits.filter((q) => !finished.includes(q.id));
      const title = m.line.replace(/^[^a-z0-9[]+/i, "");
      if (fits.length > 1 && fits.every((q) => q.chain && q.chain === fits[0].chain)) {
        // A finished chain is finished to its last step; one you can start is at its first.
        if (tab() === "completed") {
          if (fits.some((q) => !log.has(q.id))) added++, (last = { q: fits[0], title });
          for (const q of fits) log.add(q.id);
          continue;
        }
        if (tab() === "available") fits = [fits[0]];
      }
      if (fits.length === 1) {
        if (!log.has(fits[0].id)) added++, (last = { q: fits[0], title: fits[0].chain || fits[0].name });
        log.add(fits[0].id);
      } else if (fits.length) {
        // One name for several quests (the steps of a chain): ask which one it is.
        const key = tab() === "progress" ? m.name : `${tab()}:${m.name}`;
        times.set(key, (times.get(key) || 0) + 1);
        const known = ask.find((a) => a.key === key);
        if (dismissed.has(key)) continue;
        if (!known) ask.push({ key, title, ids: fits.map((q) => q.id), n: 1, tab: tab() }), (last = { q: fits[0], title, open: true });
        else if (times.get(key) > known.n) ask = ask.map((a) => (a === known ? { ...a, n: times.get(key) } : a));
      } else if (quests.length) high.add(`${quests[0].name} (Lv ${quests[0].lv})`);
    }
    if (added || JSON.stringify(ask) !== JSON.stringify(prof().ask || [])) saveProfile({ [TABS[tab()][1]]: [...log], ask });
    say(seen ? "" : "bad", !seen ? "No quest names found. Is your quest log in view?" : questions().length ? "Choose your step, or click the quest in the game." : "Scroll down for more quests.");
    if (seen) msg.push(`Found ${plural(seen)}, ${added ? `${added} newly ticked` : "nothing new"}.`);
    if (questions().length) msg.push("<b>Now choose your step</b> below.");
    if (high.size) msg.push(`Above your level, so not ticked: <b>${[...high].map(esc).join(", ")}</b>. Is your level right?`);
    renderList();
    return msg.join(" ");
  }
  // The step, when the game shows it next to the list.
  async function stepsFrom(pic) {
    if (share) share.beside = Date.now();
    const lines = await readBeside(pic);
    if (!dlg.open || view !== "sync") return;
    let found = false;
    for (const a of questions()) {
      const t = a.tab || "progress", id = findStep(lines, a.title, a.ids.filter((x) => !ticks(t).includes(x)).map((x) => P.qById.get(x)), norm);
      if (!id) continue;
      last = { q: P.qById.get(id), title: a.title };
      setTicks([...ticks(t), id], t);
      found = true;
    }
    if (!found) return;
    said = ["", questions().length ? "Step found. Choose the next one." : "Step found. Scroll down for more quests."];
    renderList();
  }
  // Read one picture after the other. get() returns a picture from prepare() or null.
  function read(get, label = "", onlyBeside = false) {
    queued++;
    const mine = batch;
    reading = reading.then(async () => {
      try {
        const pic = await get();
        if (!pic || !dlg.open || view !== "sync" || mine !== batch) return;
        if (onlyBeside) return await stepsFrom(pic);
        status(`Reading${label ? ` ${esc(label)}` : ""}…`);
        const res = await readPicture(pic, () => status("Loading the text reader (first time only, about 5 MB)…"));
        if (!dlg.open || view !== "sync" || mine !== batch) return;
        status(useResult(res) || "No quest names found. Open the quest log and make sure the names are readable.");
        if (pic.beside && (!res.tab || res.tab === tab()) && questions().length) await stepsFrom(pic);
      } catch (err) {
        status(`Could not read the picture: ${esc(err.message || err)}`);
      } finally {
        queued--;
      }
    });
  }
  function readFiles(files) {
    if (at < 2) showStep(2); // pasted earlier: go to where it says what was found
    for (const f of files)
      if (f.type.startsWith("image/"))
        read(async () => {
          const b = await createImageBitmap(f);
          return prepare(b, b.width, b.height);
        }, f.name);
  }

  // Wrong window or tab read: untick everything. A shared window is paused, because it may
  // still show the wrong tab and would tick the same quests again.
  let beforeReset = [];
  function reset() {
    beforeReset = ticks();
    last = null;
    batch++;
    if (share) showStep(2), (share.paused = true), (said = ["bad", "Paused. Press Continue reading in Quester."]);
    dismissed.clear();
    setTicks([]);
    saveProfile({ ask: questions().filter((a) => (a.tab || "progress") !== tab()) });
    showShare();
    renderList();
    status(`Unticked ${plural(beforeReset.length)}. ${share ? "Open the right tab in your quest log, then press <b>Continue reading</b>. " : ""}<button class="btn small" data-pf="unreset">Undo reset</button>`);
  }

  // ---- sharing the game window ----
  function showShare() {
    $("#pfShare").hidden = !share;
    dlg.querySelector('[data-pf="resume"]').hidden = !share?.paused;
    dlg.querySelector('[data-pf="popup"]').hidden = !share || popupOpen() || !canPopup();
    dlg.querySelector('[data-pf="share"]').innerHTML = share ? "⏹ Stop sharing" : "🖥️ Share game window <small>reads along while you scroll</small>";
  }
  const pop = () => {
    last = null;
    said = ["", `Open the <b>${TABS[tab()][0]}</b> tab in the game.`];
    return openPopup({ onClick, onClose: () => $("#pfShare") && showShare(), onTick: tick, ms: AUTO_MS }).then(() => {
      popup();
      if ($("#pfShare")) showShare();
    });
  };
  async function startShare() {
    if (!navigator.mediaDevices?.getDisplayMedia) return status("This browser cannot share the screen. Add screenshots instead.");
    let stream, popping;
    try {
      const ask = navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 5 }, displaySurface: "window" }, audio: false });
      popping = pop();
      stream = await ask;
    } catch {
      popping?.then(closePopup);
      return status("Sharing was cancelled.");
    }
    if (!dlg.open || view !== "sync") return stream.getTracks().forEach((t) => t.stop()), closePopup();
    share = { stream, lastSig: null, beside: 0, timer: setInterval(tick, AUTO_MS) };
    stream.getVideoTracks()[0].addEventListener("ended", stopShare);
    renderSync();
    status(`Sharing. Open the <b>${TABS[tab()][0]}</b> tab of your quest log in the game.`);
  }
  function tick() {
    if (!share || share.paused || queued) return;
    const v = $("#pfVideo");
    const pic = v && prepare(v, v.videoWidth, v.videoHeight, share.crop.get());
    if (!pic) return;
    if (pic.sig === share.lastSig) {
      // Nothing changed in the list. While a step is still asked, look next to it every few seconds.
      if (pic.beside && pic.tab && questions().length && Date.now() - share.beside > 5000) read(() => pic, "", true);
      return;
    }
    share.lastSig = pic.sig;
    // Which tab is open has to be sure before anything is read, unless you dragged a box yourself.
    if (!share.crop.get() && (!pic.found || !pic.tab)) return say("bad", pic.found ? "Keep the tabs of your quest log in view." : `Open your quest log on the <b>${TABS[tab()][0]}</b> tab.`);
    read(() => pic);
  }
  function stopShare() {
    if (!share) return;
    clearInterval(share.timer);
    share.stream.getTracks().forEach((t) => t.stop());
    share = null;
    closePopup();
    if (view === "sync" && $("#pfShare")) showShare();
  }

  // ---- applying ----
  async function apply() {
    const st = statuses();
    const ids = (...want) => [...st].filter(([, s]) => want.includes(s)).map(([id]) => id);
    const counts = count(st);
    const none = !ticks("completed").length;
    const check = tab() === "completed" && none ? "You ticked no finished quests, so every quest stays open. Is your Completed tab empty?"
      : none && !counts.log ? `You ticked no quests on In Progress, so ${counts.complete} quests up to level ${state.level} will be marked complete. Is your In Progress tab empty?` : "";
    if (check && !confirm(check)) return;
    const prev = { done: [...done], selected: [...selected], syncedAt: state.profile.syncedAt };
    stopShare();
    setDone(ids("log", "available", "open", "level", "chain"), false);
    setDone(ids("complete"), true);
    setSel(ids("log"), true);
    saveProfile({ syncedAt: Date.now(), ask: [], applied: true });
    ctx.onSyncDone?.();
    ctx.selectionChanged();
    await finish({ counts, prev, saved: null });
  }
  async function finish(r) {
    result = r;
    view = "result";
    render();
    r.saved = await ctx.saveToAccount();
    if (view === "result" && result === r) render();
  }
  async function undo() {
    const { prev } = result;
    setDone([...done], false);
    setDone(prev.done, true);
    setSel([...selected], false);
    setSel(prev.selected, true);
    saveProfile({ syncedAt: prev.syncedAt, applied: false });
    ctx.onSyncDone?.();
    ctx.selectionChanged();
    view = "sync";
    render();
    status("The sync was undone. Your ticks are still here.");
    await ctx.saveToAccount();
  }

  // ---- events ----
  const onClick = (e) => {
    if ((e.target === dlg && view !== "sync") || e.target.closest("[data-close]")) return dlg.close();
    const a = e.target.closest("[data-pf]")?.dataset.pf;
    if (a === "sync") openSync();
    if (a === "next") showStep(at + 1);
    if (a === "hand") showStep(3), $("#pfSearch").focus();
    if (a === "back") showStep(at - 1);
    const un = e.target.closest("[data-unlog]")?.dataset.unlog;
    if (un) {
      setTicks(ticks().filter((id) => id !== un));
      renderList();
    }
    const to = e.target.closest("[data-tab]")?.dataset.tab;
    if (to && to !== tab()) {
      saveProfile({ tab: to });
      last = null;
      if (share) share.lastSig = null;
      say("", `Open the <b>${TABS[to][0]}</b> tab in the game.`);
      renderList();
    }
    const { pick, for: pickTab } = e.target.closest("[data-pick]")?.dataset || {};
    if (pick) {
      const q = P.qById.get(pick);
      last = { q, title: q.chain || q.name };
      setTicks([...ticks(pickTab), pick], pickTab);
      if (!questions().length) said = ["", "Scroll down for more quests."];
      renderList();
    }
    const unask = e.target.closest("[data-unask]")?.dataset.unask;
    if (unask) {
      dismissed.add(unask);
      saveProfile({ ask: state.profile.ask.filter((x) => x.key !== unask) });
      renderList();
    }
    if (a === "files") $("#pfFiles").click();
    if (a === "share") share ? stopShare() : startShare();
    if (a === "apply") apply();
    if (a === "login") ctx.login();
    if (a === "undo") undo();
    if (a === "popup") pop();
    if (a === "reset") reset();
    if (a === "unreset") {
      setTicks([...beforeReset, ...ticks()]);
      renderList();
      status("Your ticks are back.");
    }
    if (a === "resume" && share) {
      Object.assign(share, { paused: false, lastSig: null });
      showShare();
      status("Reading…");
      tick();
    }
  };
  dlg.addEventListener("click", onClick);
  dlg.addEventListener("change", (e) => {
    const t = e.target;
    if (t.id === "pfLevel") {
      setLevel(t.value);
      t.value = state.level;
      dropUnfit();
    } else if (t.id === "pfJob") {
      saveProfile({ job: t.value });
      dropUnfit();
    } else if (t.id === "pfFiles") {
      readFiles([...t.files]);
      t.value = "";
    } else if (t.dataset.log) {
      const log = new Set(ticks());
      t.checked ? log.add(t.dataset.log) : log.delete(t.dataset.log);
      setTicks([...log]);
      renderList();
    }
  });
  // Quests above the level or for another job can't be in the quest log.
  function dropUnfit() {
    for (const t in TABS) {
      const fit = ticks(t).filter((id) => P.qById.get(id).lv <= state.level && forJob(P.qById.get(id), state.profile?.job));
      if (fit.length !== ticks(t).length) setTicks(fit, t);
    }
    renderList();
  }
  dlg.addEventListener("input", (e) => {
    if (e.target.id !== "pfSearch") return;
    search = e.target.value;
    renderList();
  });
  document.addEventListener("paste", (e) => {
    if (!dlg.open || view !== "sync" || !e.clipboardData?.files.length) return;
    e.preventDefault();
    readFiles([...e.clipboardData.files]);
  });
  dlg.addEventListener("dragover", (e) => view === "sync" && e.preventDefault());
  dlg.addEventListener("drop", (e) => {
    if (view !== "sync") return;
    e.preventDefault();
    readFiles([...e.dataTransfer.files]);
  });
  dlg.addEventListener("close", stopShare);
  // Sync quests only closes with its ✕ (Niels, 29 Dec 2026), so a stray click or Esc never loses your place.
  dlg.addEventListener("keydown", (e) => e.key === "Escape" && view === "sync" && e.preventDefault());
  dlg.addEventListener("cancel", (e) => e.target === dlg && view === "sync" && e.preventDefault());

  function openSync() {
    // A new sync starts with fresh lists: those of the last one are out of date.
    if (state.profile?.applied) saveProfile({ available: [], completed: [], tab: "progress", applied: false });
    // Quests finished since the last sync are no longer in the log.
    if (logIds().some((id) => done.has(id))) saveProfile({ log: logIds().filter((id) => !done.has(id)) });
    view = "sync";
    at = 0;
    render();
  }
  ctx.openProfile = (start = "home") => {
    view = "home";
    search = "";
    start === "sync" ? openSync() : render();
    if (!dlg.open) dlg.showModal();
  };
  // New data came in from another device.
  ctx.onProfileChanged = () => {
    if (!dlg.open) return;
    if (view === "sync") {
      $("#pfLevel").value = state.level;
      $("#pfJob").value = state.profile?.job || "";
      $("#pfFrom").innerHTML = fromDc();
      renderList();
    } else if (view === "home") render();
  };
}
