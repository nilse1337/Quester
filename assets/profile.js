// "My Profile" (menu under your Discord name) with "Sync quests": enter your level and job,
// tick what is in your quest log (by hand, from screenshots or by sharing the game window),
// and every other quest up to your level is marked as done.
import { createMatcher } from "./ocr-match.js";
import { cropBox, prepare, readPicture } from "./capture.js";
import { JOBS, forJob, inventory, isRecurring, stepsOf } from "./inventory.js";
import { initTutorial } from "./tutorial.js";

const AUTO_MS = 2500;
const REGIONS = ["MapleIsland", "VictoriaIsland", "Ossyria", "Other", "Event"];

export function initProfile(ctx) {
  const { data, P, state, selected, done, save, setSel, setDone, setLevel, esc, $, npcImg } = ctx;
  const matcher = createMatcher(data.quests);
  const dlg = $("#profileDlg");
  const tutorial = initTutorial(ctx);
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
  const logIds = () => (state.profile?.log || []).filter((id) => P.qById.has(id));
  // Every tick is saved straight away, so a half-finished sync is not lost either.
  function saveProfile(change) {
    Object.assign(prof(), change, { at: Date.now() });
    save();
  }
  // Names read from the game that can be several quests, until enough of those are ticked.
  // [{key, title, ids, n: how often the name was in one picture}]
  const dismissed = new Set();
  const questions = () => (state.profile?.ask || []).filter((a) => a.ids.filter((id) => logIds().includes(id)).length < a.n && a.ids.some((id) => P.qById.has(id)));
  const statuses = () => inventory(data.quests, { level: state.level, job: state.profile?.job, log: logIds() });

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
      <div class="note">Quester can't look into the game. You show or tick the quests you are doing now, and Quester marks the rest up to your level as done.</div>
      <div class="pf-step"><b><i>1</i> Fill in your character</b>
        <div class="note">The level and job your character has in the game right now.</div>
        <div class="row"><label class="field">Level <input id="pfLevel" type="number" min="1" max="200" value="${state.level}"></label>
        <label class="field">Job <select id="pfJob"><option value="">Choose your job</option>${classes
          .map((c) => (c === "Beginner" ? opt(c) : `<optgroup label="${c}">${Object.keys(JOBS).filter((j) => JOBS[j] === c).map(opt).join("")}</optgroup>`))
          .join("")}</select></label></div><div class="note" id="pfFrom">${fromDc()}</div></div>
      <div class="pf-step"><b><i>2</i> Let Quester read your quest log</b> <span class="muted small">optional</span> <button class="btn small pf-reset" data-tut="shots">❓ Show me how</button>
        <div class="note">Open your <b>quest log</b> in the game on the <b>In Progress</b> tab. Then paste a screenshot of it, or share your game window and scroll through the list. Quester ticks the quests it reads, and fills in your level and job if the bar at the bottom of the game is in view. Pictures stay on your own device. Rather do it by hand? Go on to step 3.</div>
        <div class="row"><button class="btn" data-pf="files">🖼️ Add screenshots</button><button class="btn" data-pf="share">🖥️ Share game window</button><span class="muted small">or paste with Ctrl+V</span>
          <input id="pfFiles" type="file" accept="image/*" multiple hidden></div>
        <div id="pfShare" hidden><div class="scan-stage" id="pfStage"><video id="pfVideo" muted playsinline></video><div class="scan-crop" id="pfCrop" hidden></div></div>
          <div class="row"><button class="btn primary" data-pf="resume" hidden>▶ Continue reading</button></div>
          <div class="note"><b>Now go to your game</b> and scroll slowly through your quest log. Wait about 3 seconds on every part, Quester reads along. At the end of the list, press <b>Stop sharing</b>. Does it miss quests? Drag a box over the quest names in the picture above.</div></div>
        <div class="note" id="pfStatus" role="status"></div></div>
      <div class="pf-step"><b><i>3</i> Tick every quest in your quest log, at the step you are on</b> <button class="btn small pf-reset" data-tut="hand">❓ Show me how</button> <button class="btn small" data-pf="reset" title="Untick every quest and start over">↺ Reset ticks</button>
        <div class="note">Check that every quest on your <b>In Progress</b> tab is ticked here, because a quest you leave out is marked as done. <b>Does a quest have several steps?</b> Click it in your quest log, see what it asks for, and tick only the step with the same task. The steps before it are marked as done by themselves.</div>
        <div class="search"><span>🔍</span><input id="pfSearch" type="search" placeholder="Search quest or NPC…" autocomplete="off" value="${esc(search)}"></div>
        <div id="pfList"></div></div>
      <div class="pf-foot"><span id="pfSum"></span><button class="btn primary" data-pf="apply">✔ I've ticked all quests in my log</button></div>`;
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

  const NOTE = { chain: "stays open: a quest before it isn't finished", recurring: "stays open unless ticked", hidden: "stays open: only shows up in the game with a pet that turned into a doll" };
  // What the quest asks for, to compare with the quest log in the game.
  const task = (q) => (q.need.length ? `${q.need.slice(0, 2).map((n) => `${n.c}× ${n.nm}`).join(", ")}${q.need.length > 2 ? "…" : ""}` : q.end ? `Talk to ${q.end}` : "");
  function row(q, st, locked) {
    const s = st.get(q.id), step = steps.get(q.id);
    return `<label class="pf-row ${s === "log" ? "on" : ""}">${locked ? "" : `<input type="checkbox" data-log="${q.id}" ${s === "log" ? "checked" : ""}>`}${npcImg(q.npc, "npcmini")}
      <span><span class="qname">${esc(q.name)}</span><small class="muted">${esc(q.npc || "No NPC")}${s === "log" ? " · in your quest log" : NOTE[s] ? ` · ${NOTE[s]}` : ""}</small>${step ? `<small class="pf-where"><b>Step ${step.n} of ${step.of}</b> of “${esc(q.chain)}”${task(q) ? `: ${esc(task(q))}` : ""}</small>` : ""}</span><span class="lv">Lv ${q.lv}</span></label>`;
  }
  function renderList() {
    const st = statuses();
    const s = search.trim().toLowerCase();
    const shown = data.quests
      .filter((q) => (st.get(q.id) === "log" || forJob(q, state.profile?.job)) && (!s || `${q.name} ${q.chain || ""} ${q.npc}`.toLowerCase().includes(s)))
      .sort((a, b) => Math.max(1, a.lv) - Math.max(1, b.lv) || (a.chain || a.name).localeCompare(b.chain || b.name) || (steps.get(a.id)?.n || 0) - (steps.get(b.id)?.n || 0));
    const main = shown.filter((q) => st.get(q.id) === "log" || (!isRecurring(q) && q.lv <= state.level));
    const recurring = shown.filter((q) => isRecurring(q) && st.get(q.id) !== "log" && q.lv <= state.level);
    const above = shown.filter((q) => q.lv > state.level && st.get(q.id) !== "log");
    // Keep opened groups open and the scroll position while ticking.
    const opened = new Set([...dlg.querySelectorAll("#pfList details[open]")].map((d) => d.dataset.k));
    const top = $("#pfList .pf-scroll")?.scrollTop || 0;
    const fold = (k, title, list, locked) =>
      list.length ? `<details data-k="${k}" ${s || opened.has(k) ? "open" : ""}><summary>${title} <span class="muted">${list.length}</span></summary>${list.map((q) => row(q, st, locked)).join("")}</details>` : "";
    const groups = REGIONS.map((r) => [r, main.filter((q) => q.region === r)]).filter(([, l]) => l.length);
    const ticked = data.quests.filter((q) => st.get(q.id) === "log");
    const asks = questions()
      .map(
        (a) => `<div class="pf-ask"><div><b>${esc(a.title)}</b> Which step are you on? <button class="btn ghost small" data-unask="${esc(a.key)}" title="Not in my quest log">✕</button><small>Click this quest in your quest log in the game, see what it asks for, and choose the same task here.</small></div>
        ${a.ids
          .map((id) => P.qById.get(id))
          .filter((q) => q && st.get(q.id) !== "log")
          .map((q) => `<button class="btn small" data-pick="${q.id}" title="${esc(q.need.map((n) => `${n.c}× ${n.nm}`).join(", "))}">${steps.has(q.id) ? `Step ${steps.get(q.id).n}: ` : ""}${esc(q.name)}${task(q) ? `<small>${esc(task(q))}</small>` : ""}</button>`)
          .join("")}</div>`
      )
      .join("");
    $("#pfList").innerHTML = `${asks}${ticked.length ? `<div class="pf-ticked">${ticked.map((q) => `<button class="btn small" data-unlog="${q.id}" title="Untick">${esc(q.name)} ✕</button>`).join("")}</div>` : ""}<div class="pf-scroll">${
      groups.map(([r, l]) => `<div class="pf-group">${esc(ctx.regionName(r))} <span class="muted">${l.length}</span></div>${l.map((q) => row(q, st)).join("")}`).join("") +
        fold("recurring", "Daily, weekly and event quests", recurring) +
        fold("above", `Above level ${state.level}: still open`, above, true) || `<div class="empty">No quests found.</div>`
    }</div>`;
    $("#pfList .pf-scroll").scrollTop = top;
    const c = count(st);
    $("#pfSum").innerHTML = state.profile?.job ? `<b>${c.log}</b> in your log · <b>${c.complete}</b> will be marked complete · <b>${c.open}</b> stay open` : "Choose your job first (step 1).";
    if (state.profile?.job && asks) $("#pfSum").textContent = "First choose the step you are on, above the list (step 3).";
    dlg.querySelector('[data-pf="reset"]').disabled = !logIds().length && !asks;
    dlg.querySelector('[data-pf="apply"]').disabled = !state.profile?.job || !!asks;
  }
  function count(st) {
    const c = { log: 0, complete: 0, level: 0, chain: 0, recurring: 0, hidden: 0, job: 0 };
    for (const s of st.values()) c[s]++;
    c.open = c.level + c.chain;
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
    if (char.tab && char.tab !== "progress") {
      if (char.job || char.level) renderList();
      msg.push(`The <b>${char.tab === "completed" ? "Completed" : "Available"}</b> tab is open, so no quests were ticked. Open <b>In Progress</b>.`);
      return msg.join(" ");
    }

    const log = new Set(logIds());
    let added = 0, seen = 0;
    const high = new Set(), times = new Map();
    let ask = [...(prof().ask || [])];
    for (const m of matcher.matchText(char.lines.join("\n"))) {
      const quests = m.ids.map((id) => P.qById.get(id)).filter((q) => forJob(q, state.profile?.job));
      const fits = quests.filter((q) => q.lv <= state.level);
      if (quests.length) seen++;
      if (fits.length === 1) {
        if (!log.has(fits[0].id)) added++;
        log.add(fits[0].id);
      } else if (fits.length) {
        // One name for several quests (the steps of a chain): ask which one it is.
        const key = m.name;
        times.set(key, (times.get(key) || 0) + 1);
        const known = ask.find((a) => a.key === key);
        if (dismissed.has(key)) continue;
        if (!known) ask.push({ key, title: m.line.replace(/^[^a-z0-9[]+/i, ""), ids: fits.map((q) => q.id), n: 1 });
        else if (times.get(key) > known.n) ask = ask.map((a) => (a === known ? { ...a, n: times.get(key) } : a));
      } else if (quests.length) high.add(`${quests[0].name} (Lv ${quests[0].lv})`);
    }
    if (added || JSON.stringify(ask) !== JSON.stringify(prof().ask || [])) saveProfile({ log: [...log], ask });
    if (seen) msg.push(`Found ${plural(seen)}, ${added ? `${added} newly ticked` : "nothing new"}.`);
    if (questions().length) msg.push("<b>Now choose the step you are on</b> for the quests in the box below: the game shows only their name.");
    if (high.size) msg.push(`Above your level, so not ticked: <b>${[...high].map(esc).join(", ")}</b>. Is your level right?`);
    renderList();
    return msg.join(" ");
  }
  // Read one picture after the other. get() returns a picture from prepare() or null.
  function read(get, label = "") {
    queued++;
    const mine = batch;
    reading = reading.then(async () => {
      try {
        const pic = await get();
        if (!pic || !dlg.open || view !== "sync" || mine !== batch) return;
        status(`Reading${label ? ` ${esc(label)}` : ""}…`);
        const res = await readPicture(pic, () => status("Loading the text reader (first time only, about 5 MB)…"));
        if (!dlg.open || view !== "sync" || mine !== batch) return;
        status(useResult(res) || "No quest names found. Open the quest log and make sure the names are readable.");
      } catch (err) {
        status(`Could not read the picture: ${esc(err.message || err)}`);
      } finally {
        queued--;
      }
    });
  }
  function readFiles(files) {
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
    beforeReset = logIds();
    batch++;
    if (share) share.paused = true;
    dismissed.clear();
    saveProfile({ log: [], ask: [] });
    showShare();
    renderList();
    status(`Unticked ${plural(beforeReset.length)}. ${share ? "Open the right tab in your quest log, then press <b>Continue reading</b>. " : ""}<button class="btn small" data-pf="unreset">Undo reset</button>`);
  }

  // ---- sharing the game window ----
  function showShare() {
    $("#pfShare").hidden = !share;
    dlg.querySelector('[data-pf="resume"]').hidden = !share?.paused;
    dlg.querySelector('[data-pf="share"]').textContent = share ? "⏹ Stop sharing" : "🖥️ Share game window";
  }
  async function startShare() {
    if (!navigator.mediaDevices?.getDisplayMedia) return status("This browser cannot share the screen. Add screenshots instead.");
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 5 } }, audio: false });
    } catch {
      return status("Sharing was cancelled.");
    }
    if (!dlg.open || view !== "sync") return stream.getTracks().forEach((t) => t.stop());
    share = { stream, lastSig: null, timer: setInterval(tick, AUTO_MS) };
    stream.getVideoTracks()[0].addEventListener("ended", stopShare);
    renderSync();
    status("Sharing. Open your quest log in the game, on the <b>In Progress</b> tab.");
  }
  function tick() {
    if (!share || share.paused || queued) return;
    const v = $("#pfVideo");
    const pic = v && prepare(v, v.videoWidth, v.videoHeight, share.crop.get());
    if (!pic || pic.sig === share.lastSig) return; // nothing changed on screen
    share.lastSig = pic.sig;
    read(() => pic);
  }
  function stopShare() {
    if (!share) return;
    clearInterval(share.timer);
    share.stream.getTracks().forEach((t) => t.stop());
    share = null;
    if (view === "sync" && $("#pfShare")) showShare();
  }

  // ---- applying ----
  async function apply() {
    const st = statuses();
    const ids = (...want) => [...st].filter(([, s]) => want.includes(s)).map(([id]) => id);
    const counts = count(st);
    if (!counts.log && !confirm(`You ticked no quests, so all ${counts.complete} quests up to level ${state.level} will be marked complete. Is your quest log empty?`)) return;
    const prev = { done: [...done], selected: [...selected], syncedAt: state.profile.syncedAt };
    stopShare();
    setDone(ids("log", "level", "chain"), false);
    setDone(ids("complete"), true);
    setSel(ids("log"), true);
    saveProfile({ syncedAt: Date.now(), ask: [] });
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
    saveProfile({ syncedAt: prev.syncedAt });
    ctx.onSyncDone?.();
    ctx.selectionChanged();
    view = "sync";
    render();
    status("The sync was undone. Your ticks are still here.");
    await ctx.saveToAccount();
  }

  // ---- events ----
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg || e.target.closest("[data-close]")) return dlg.close();
    const a = e.target.closest("[data-pf]")?.dataset.pf;
    if (a === "sync") openSync(), tutorial.first();
    const un = e.target.closest("[data-unlog]")?.dataset.unlog;
    if (un) {
      saveProfile({ log: logIds().filter((id) => id !== un) });
      renderList();
    }
    const pick = e.target.closest("[data-pick]")?.dataset.pick;
    if (pick) {
      saveProfile({ log: [...new Set([...logIds(), pick])] });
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
    if (a === "reset") reset();
    if (a === "unreset") {
      saveProfile({ log: [...new Set([...beforeReset, ...logIds()])] });
      renderList();
      status("Your ticks are back.");
    }
    if (a === "resume" && share) {
      Object.assign(share, { paused: false, lastSig: null });
      showShare();
      status("Reading…");
      tick();
    }
  });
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
      const log = new Set(logIds());
      t.checked ? log.add(t.dataset.log) : log.delete(t.dataset.log);
      saveProfile({ log: [...log] });
      renderList();
    }
  });
  // Quests above the level or for another job can't be in the log.
  function dropUnfit() {
    const log = logIds().filter((id) => P.qById.get(id).lv <= state.level && forJob(P.qById.get(id), state.profile?.job));
    if (log.length !== logIds().length) saveProfile({ log });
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

  function openSync() {
    // Quests finished since the last sync are no longer in the log.
    if (logIds().some((id) => done.has(id))) saveProfile({ log: logIds().filter((id) => !done.has(id)) });
    view = "sync";
    render();
  }
  ctx.openProfile = (start = "home") => {
    view = "home";
    search = "";
    start === "sync" ? openSync() : render();
    if (!dlg.open) dlg.showModal();
    if (view === "sync") tutorial.first();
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
