// How to enter your quests, on top of "Sync quests": by screenshot, by sharing the game window or by hand.
// Opens from every [data-tut] button in that window, one step at a time.
// The game windows are drawn here, so no real player is shown.
const list = (...names) => names.map((n, i) => `<p class="${i ? "" : "on"}">${n}</p>`).join("");
const log = (extra = "") => `<div class="tg"><div class="tw"><div class="tt">QUEST<i>✕</i></div><div class="ttabs"><u>Available</u><u class="on">In Progress</u><u>Completed</u></div>
    <div class="tl"><b>Victoria Island</b>${list("Olaf's Training", "Alex the Runaway Kid", "I'm Bored")}</div></div>${extra}</div>`;
export const PIC = { log: log() };

export function initTutorial({ $ }) {
  const dlg = $("#tutDlg");
  // Phones and tablets cannot share a screen, and the game's own screenshots are made on the PC.
  const canShare = !!navigator.mediaDevices?.getDisplayMedia;

  const keys = (...k) => `<div class="tk">${k.map((x) => `<kbd>${x}</kbd>`).join("<em>+</em>")}</div>`;
  const picker = `<div class="tpick"><span>Step 1<small>8× Stump, 8× Slime</small></span><span class="on">✔ Step 2<small>8× Pig, 8× Orange Mushroom</small></span></div>`;

  // [title, one or two short points, picture]. Keep it this short: Niels, 29 Dec 2026.
  const CHAR = ["Fill in your level and job", ["As in the game right now"],
    `<div class="tbar"><b>LV.</b><i>1</i><i>7</i><span>Thief<br>Your name</span></div><div class="tform">Level <u>17</u> Job <u>Thief ▾</u></div>`];
  const OPEN = ["Open your quest log", ["Take the tab with the <b>shortest list</b>", "Pick the same tab in Quester"], log()];
  const STEP = ["Choose your step", ["Click the quest in the game", "Pick the same task in Quester"],
    `<div class="tg"><div class="tw"><div class="tt">QUEST<i>✕</i></div><div class="tl"><b>Olaf's Training</b><p>Pig 3 / 8</p><p>Orange Mushroom 0 / 8</p></div></div></div>${picker}`];

  const WAYS = {
    shots: { tab: "🖼️ Screenshots", steps: [OPEN,
      ["Take a screenshot", ["<kbd>Windows</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd>", "Drag a box around the quest log"], keys("⊞ Windows", "Shift", "S") + log(`<div class="tsel"></div>`)],
      ["Paste it here", ["<kbd>Ctrl</kbd> + <kbd>V</kbd>", "Long list? Scroll and paste another"], keys("Ctrl", "V") + `<div class="tok">✔ Found 3 quests</div>`],
      STEP] },
    share: { tab: "🖥️ Share game window", steps: [OPEN,
      ["Press Share game window", ["Choose <b>Window</b>, then <b>MapleStory</b>", "A pop-up stays on top of the game"],
        `<div class="tshare"><b>Choose what to share</b><div><u>Tab</u><u class="on">Window</u><u>Entire screen</u></div><div><s class="on">🍁<small>MapleStory</small></s><s>📁<small>Other window</small></s></div><em>Share</em></div>`],
      ["Scroll through your quest log", ["Slowly: the pop-up counts along", "Then press <b>Stop sharing</b>"], log(`<span class="tscroll">↕</span>`)],
      STEP] },
    hand: { tab: "✋ Tick by hand", steps: [CHAR, OPEN,
      ["Tick the same quests here", ["Search by name", "Don't skip any"], `<div class="tform tsearch">🔍 <u>Olaf's Training</u></div>${picker}`],
      STEP] },
  };

  let way, at;
  function draw() {
    const { steps } = WAYS[way], [title, points, pic] = steps[at], end = at === steps.length - 1;
    dlg.innerHTML = `<div class="sethead"><h3 id="tutTitle">❓ How to enter your quests</h3><button class="btn ghost" data-close title="Close" aria-label="Close">✕</button></div>
      ${canShare ? `<div class="ttabbar" role="group" aria-label="How do you want to enter your quests?">${Object.keys(WAYS).map((k) => `<button class="btn ${k === way ? "primary" : ""}" aria-pressed="${k === way}" data-way="${k}">${WAYS[k].tab}</button>`).join("")}</div>` : ""}
      <div class="tstep"><div class="tpic" aria-hidden="true">${pic}</div><div class="ttxt" role="status"><i>${at + 1}</i><div><b>${title}</b><ul>${points.map((x) => `<li>${x}</li>`).join("")}</ul></div></div></div>
      <div class="tfoot"><button class="btn" data-go="-1" ${at ? "" : "disabled"}>← Back</button><span>${at + 1} of ${steps.length}</span>${end ? `<button class="btn primary" data-close>Got it</button>` : `<button class="btn primary" data-go="1">Next →</button>`}</div>`;
  }
  document.addEventListener("click", (e) => {
    const to = e.target.closest("[data-tut]")?.dataset.tut;
    if (!to) return;
    way = canShare ? to : "hand";
    at = 0;
    draw();
    dlg.showModal();
  });
  dlg.addEventListener("click", (e) => {
    const { way: to, go } = e.target.closest("[data-way], [data-go]")?.dataset || {};
    if (to) {
      way = to;
      at = 0;
      draw();
      dlg.querySelector(`[data-way="${way}"]`).focus();
    } else if (go) {
      at += +go;
      draw();
      dlg.querySelector(".tfoot .primary").focus();
    } else if (e.target === dlg || e.target.closest("[data-close]")) dlg.close();
  });
  // A screenshot pasted while this is open goes to the window under it.
  document.addEventListener("paste", (e) => e.clipboardData?.files.length && dlg.close());
}
