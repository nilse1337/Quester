// Screen-share scan: read quest names from the shared game window with OCR
// (Tesseract.js, runs in the browser) and record them in the order they show up.
import { createMatcher } from "./ocr-match.js";
import { cropBox, prepare, readPicture } from "./capture.js";

const AUTO_MS = 2500;

export function initScan(ctx) {
  const { data, P, state, selected, done, save, setSel, esc, $, npcImg } = ctx;
  const matcher = createMatcher(data.quests);
  const panel = $("#scanPanel"), video = $("#scanVideo"), stage = $("#scanStage"), cropEl = $("#scanCrop");
  const status = (t) => ($("#scanStatus").innerHTML = t);

  let stream = null, busy = false, auto = false, timer = null, lastSig = null;
  let batch = 0; // goes up on reset, so a picture from before it is ignored
  state.scanned = (state.scanned || []).filter((id) => P.qById.has(id));

  // ---- panel ----
  document.addEventListener("click", (e) => {
    if (!e.target.closest("[data-open-scan]")) return;
    e.preventDefault();
    if (location.hash && !location.hash.startsWith("#quests")) location.hash = "#quests";
    panel.hidden = false;
    renderList();
    setTimeout(() => panel.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  });
  $("#scanClose").onclick = () => {
    stop();
    panel.hidden = true;
  };

  // ---- sharing ----
  $("#scanShare").onclick = async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) return status("Your browser cannot share the screen. Use Chrome, Edge or Firefox on a computer.");
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 5 } }, audio: false });
    } catch {
      return status("Sharing was cancelled.");
    }
    video.srcObject = stream;
    await video.play().catch(() => {});
    stream.getVideoTracks()[0].addEventListener("ended", stop);
    $("#scanEmpty").hidden = true;
    for (const b of ["#scanNow", "#scanStop"]) $(b).disabled = false;
    status("Sharing. Drag a box over the quest names, then press <b>Scan now</b> or turn on <b>Auto scan</b>.");
  };
  function stop() {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
    setAuto(false);
    $("#scanEmpty").hidden = false;
    for (const b of ["#scanNow", "#scanStop"]) $(b).disabled = true;
  }
  $("#scanStop").onclick = () => {
    stop();
    status("Stopped sharing.");
  };

  const crop = cropBox({ stage, video, box: cropEl, active: () => stream, onChange: () => (lastSig = null) });

  // ---- OCR ----
  async function scanOnce(manual) {
    if (busy || !stream) return;
    const f = prepare(video, video.videoWidth, video.videoHeight, crop.get());
    if (!f) return;
    if (!manual && f.sig === lastSig) return; // nothing changed on screen
    lastSig = f.sig;
    busy = true;
    const mine = batch;
    try {
      status("Reading…");
      const res = await readPicture(f, () => status("Loading the text reader (first time only, about 5 MB)…"));
      if (mine !== batch) return;
      const found = res.tab === "completed" ? [] : matcher.matchText(res.lines.join("\n"));
      let added = 0;
      const seenNow = new Map(); // name -> times seen in this frame
      for (const m of found) {
        const k = (seenNow.get(m.name) || 0) + 1;
        seenNow.set(m.name, k);
        // A name used by several quests (e.g. donation chains) is recorded once per time it
        // shows on screen, so scanning the same window again adds nothing.
        // Done quests are skipped: they stay out of the list.
        const open = m.ids.filter((x) => !done.has(x));
        if (open.filter((x) => state.scanned.includes(x)).length >= k) continue;
        const id = open.find((x) => !state.scanned.includes(x));
        if (id) {
          state.scanned.push(id);
          added++;
        }
      }
      save();
      renderList();
      const t = new Date().toLocaleTimeString();
      status(
        res.tab === "completed"
          ? `${t}: the <b>Completed</b> tab is open, so nothing was recorded. Open <b>In Progress</b> or <b>Available</b>.`
          : found.length
          ? `${t}: found ${found.length} quest name${found.length > 1 ? "s" : ""}${added ? `, ${added} new` : ", nothing new"}.${found.some((m) => m.ids.length > 1) ? " Some names are quest chains: check in the list if that is your step." : ""}`
          : `${t}: no quest names found. Open the quest log and drag a box over the names.`
      );
    } catch (err) {
      status(`Could not read the screen: ${esc(err.message || err)}`);
    } finally {
      busy = false;
    }
  }
  $("#scanNow").onclick = () => scanOnce(true);

  function setAuto(on) {
    auto = on;
    $("#scanAuto").classList.toggle("on", on);
    clearInterval(timer);
    if (on) timer = setInterval(() => scanOnce(false), AUTO_MS);
  }
  $("#scanAuto").onclick = () => {
    if (!stream) return status("Share your game window first.");
    setAuto(!auto);
    if (auto) scanOnce(true);
  };

  // ---- recorded list ----
  // Grouped per area, like the quest log in the game; inside an area the recorded order is kept.
  const AREAS = ["MapleIsland", "VictoriaIsland", "Ossyria", "Other", "Event"];
  const area = (id) => P.qById.get(id)?.region || "Other";
  const areaRank = (id) => {
    const i = AREAS.indexOf(area(id));
    return i < 0 ? AREAS.length : i;
  };
  // Done quests are hidden, but stay recorded so that undoing "done" brings them back.
  const recorded = () => state.scanned.filter((id) => !done.has(id));
  function renderList() {
    state.scanned.sort((a, b) => areaRank(a) - areaRank(b)); // stable: keeps the order inside an area
    const list = recorded();
    $("#scanCount").textContent = list.length ? `${list.length}` : "";
    let lastArea = null;
    $("#scanList").innerHTML = list.length
      ? list
          .map((id) => {
            const q = P.qById.get(id);
            const head = q.region !== lastArea ? `<li class="sgroup">${esc(ctx.regionName(q.region))} <span class="muted">${list.filter((x) => area(x) === q.region).length}</span></li>` : "";
            lastArea = q.region;
            return `${head}<li data-id="${id}">${npcImg(q.npc, "npcmini")}<span class="sname"><a class="qref" data-info="${id}">${esc(q.name)}</a><small class="muted">${esc(q.npc || "")} · Lv ${q.lv}${selected.has(id) ? " · ✓ selected" : ""}</small></span>
              <span class="sbtn"><button class="btn ghost small" data-mv="-1" title="Move up">↑</button><button class="btn ghost small" data-mv="1" title="Move down">↓</button><button class="btn ghost small" data-rm title="Remove">✕</button></span></li>`;
          })
          .join("")
      : `<li class="muted empty-li">Nothing recorded yet.</li>`;
    for (const b of ["#scanAdd", "#scanOnly"]) $(b).disabled = !list.length;
  }
  $("#scanList").addEventListener("click", (e) => {
    const li = e.target.closest("li[data-id]");
    if (!li) return;
    const list = state.scanned, i = list.indexOf(li.dataset.id);
    if (i < 0) return;
    const mv = e.target.closest("[data-mv]");
    if (mv) {
      const step = Number(mv.dataset.mv);
      let j = i + step;
      while (done.has(list[j])) j += step; // jump over hidden quests
      if (j < 0 || j >= list.length || area(list[j]) !== area(list[i])) return; // move inside its area
      [list[i], list[j]] = [list[j], list[i]];
    } else if (e.target.closest("[data-rm]")) list.splice(i, 1);
    else return;
    save();
    renderList();
  });
  $("#scanAdd").onclick = () => {
    setSel(recorded(), true);
    ctx.selectionChanged();
    renderList();
    status(`Added ${recorded().length} quests to your selection. <a href="#route">Plan the route →</a>`);
  };
  $("#scanOnly").onclick = () => {
    setSel([...selected], false);
    setSel(recorded(), true);
    ctx.selectionChanged();
    location.hash = "#route";
  };
  $("#scanClear").onclick = () => {
    const wasAuto = auto;
    batch++;
    setAuto(false); // the wrong tab may still be open
    state.scanned = [];
    save();
    renderList();
    status(`List emptied.${wasAuto ? " Auto scan is off: open the right tab in your quest log and turn it on again." : ""}`);
  };

  ctx.onDoneChanged = renderList;
  renderList();
  return { stop };
}
