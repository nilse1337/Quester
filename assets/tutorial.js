// How to enter your quests, on top of "Sync quests": by screenshot, by sharing the game window or by hand.
// Opens by itself the first time (state.tutSeen, per browser) and from every [data-tut] button in that window.
// The game windows are drawn here, so no real player is shown.
export function initTutorial({ state, save, $ }) {
  const dlg = $("#tutDlg");
  // Phones and tablets cannot share a screen, and the game's own screenshots are made on the PC.
  const canShare = !!navigator.mediaDevices?.getDisplayMedia;

  const keys = (...k) => `<div class="tk">${k.map((x) => `<kbd>${x}</kbd>`).join("<em>+</em>")}</div>`;
  const list = (...names) => names.map((n, i) => `<p class="${i ? "" : "on"}">${n}</p>`).join("");
  const log = (extra = "") => `<div class="tg"><div class="tw"><div class="tt">QUEST<i>✕</i></div><div class="ttabs"><u>Available</u><u class="on">In Progress</u><u>Completed</u></div>
    <div class="tl"><b>Victoria Island</b>${list("Olaf's Training", "Alex the Runaway Kid", "I'm Bored")}</div></div>${extra}</div>`;
  const picker = `<div class="tpick"><span>Step 1<small>8× Stump, 8× Slime</small></span><span class="on">✔ Step 2<small>8× Pig, 8× Orange Mushroom</small></span></div>`;

  const CHAR = ["Fill in your level and job", "Use the level and job your character has <b>in the game right now</b>. Quester uses them to work out which quests you can already have finished.",
    `<div class="tbar"><b>LV.</b><i>1</i><i>7</i><span>Thief<br>Your name</span></div><div class="tform">Level <u>17</u> Job <u>Thief ▾</u></div>`];
  const OPEN = ["Open your quest log in the game", "Open the <b>In Progress</b> tab. Not Available and not Completed: Quester only needs the quests you are doing now. Make sure nothing covers the list.", log()];
  const STEP = ["Choose the step you are on", "Many quests have several steps, but the game shows only one name for all of them. <b>Click the quest in your quest log</b>, look at what it asks for, and choose the step with the same task. The steps before it are marked as done by themselves.",
    `<div class="tg"><div class="tw"><div class="tt">QUEST<i>✕</i></div><div class="tl"><b>Olaf's Training</b><p>Pig 3 / 8</p><p>Orange Mushroom 0 / 8</p></div></div></div>${picker}`];
  const END = ["Check the list and finish", "Is every quest from your quest log ticked, and nothing else? Press the button at the bottom. <b>Every other quest up to your level is then marked as done.</b> You can undo it right after.",
    `<div class="tdone">✔ I've ticked all quests in my log</div>`];

  const WAYS = {
    shots: { tab: "🖼️ Screenshots", you: "You take a screenshot of your quest log and paste it here. Quester reads the names and ticks the quests.", steps: [CHAR, OPEN,
      ["Take a screenshot", "Press <kbd>Windows</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd>. The screen turns darker. Hold the left mouse button and drag a box around the whole quest window. Take the bar at the bottom of the game with it and your level and job are filled in too.", keys("⊞ Windows", "Shift", "S") + log(`<div class="tsel"></div>`)],
      ["Paste it in Quester", "Come back to this page and press <kbd>Ctrl</kbd> + <kbd>V</kbd>. You don't have to save the picture first. <b>More quests than fit in the window?</b> Scroll down in the game and paste another screenshot.", keys("Ctrl", "V") + `<div class="tok">✔ Found 3 quests, 3 newly ticked</div>`],
      STEP, END] },
    share: { tab: "🖥️ Share game window", you: "You show Quester your game window and scroll through your quest log. Quester reads along and ticks the quests.", steps: [CHAR, OPEN,
      ["Share your game window", "Press <b>Share game window</b>. Your browser asks what you want to share: choose <b>Window</b>, click <b>MapleStory</b> and press <b>Share</b>. Only this page sees it, and nothing is recorded or sent.",
        `<div class="tshare"><b>Choose what to share</b><div><u>Tab</u><u class="on">Window</u><u>Entire screen</u></div><div><s class="on">🍁<small>MapleStory</small></s><s>📁<small>Other window</small></s></div><em>Share</em></div>`],
      ["Scroll slowly through your quest log", "Put the game next to this page, so you can see the quests being ticked. Wait about <b>3 seconds</b> on every part of the list before you scroll on. Don't minimize the game. At the end of the list? Press <b>Stop sharing</b>.", log(`<span class="tscroll">↕</span>`) + `<div class="tok">✔ Found 3 quests, 3 newly ticked</div>`],
      STEP, END] },
    hand: { tab: "✋ Tick by hand", you: "You look in your quest log and tick the same quests here yourself.", steps: [CHAR, OPEN,
      ["Search each quest and tick it", "Type the name you see in your quest log in the search box and tick the quest. Do this for <b>every</b> quest on the In Progress tab, because a quest you forget is marked as done.",
        `<div class="tform tsearch">🔍 <u>Olaf's Training</u></div>${picker}`],
      STEP,
      ["Can't find a quest?", "First check your level and job. Daily, weekly and event quests are in their own group at the bottom of the list. Quests above your level can't be ticked.", `<div class="tfold"><p>▸ Daily, weekly and event quests</p><p>▸ Above level 17: still open</p></div>`],
      END] },
  };

  function draw(way) {
    const w = WAYS[way];
    const tabs = Object.keys(WAYS).filter((k) => canShare || k === "hand");
    dlg.innerHTML = `<div class="sethead"><h3 id="tutTitle">❓ How to enter your quests</h3><button class="btn ghost" data-close title="Close" aria-label="Close">✕</button></div>
      <p>Quester can't look into the game. Show it which quests you are doing now, and it works out which ones you have finished.${canShare ? " Choose the way you like best:" : ""}</p>
      ${canShare ? `<div class="ttabbar" role="group" aria-label="How do you want to enter your quests?">${tabs.map((k) => `<button class="btn ${k === way ? "primary" : ""}" aria-pressed="${k === way}" data-way="${k}">${WAYS[k].tab}</button>`).join("")}</div>` : ""}
      <p class="tyou">${w.you}${canShare ? "" : " On the PC you play on, Quester can also read them from a screenshot."}</p>
      <ol class="tsteps">${w.steps.map(([t, d, pic], i) => `<li><div class="tpic" aria-hidden="true">${pic}</div><div class="ttxt"><i>${i + 1}</i><div><b>${t}</b><p>${d}</p></div></div></li>`).join("")}</ol>
      <div class="tfoot"><button class="btn primary" data-close>Got it, enter my quests</button></div>`;
  }
  function open(way) {
    draw(canShare ? way : "hand");
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    if (state.tutSeen) return;
    state.tutSeen = true;
    save();
  }
  document.addEventListener("click", (e) => {
    const way = e.target.closest("[data-tut]")?.dataset.tut;
    if (way) open(way);
  });
  dlg.addEventListener("click", (e) => {
    const way = e.target.closest("[data-way]")?.dataset.way;
    if (way) {
      draw(way);
      dlg.querySelector(`[data-way="${way}"]`).focus();
    } else if (e.target === dlg || e.target.closest("[data-close]")) dlg.close();
  });
  // A screenshot pasted while this is open goes to the window under it.
  document.addEventListener("paste", (e) => e.clipboardData?.files.length && dlg.close());

  return { first: () => state.tutSeen || open("shots") };
}
