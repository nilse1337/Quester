// A welcome like on damagecheck.it that leads straight to "Sync quests". It opens by itself
// once for everyone who has not synced yet, also when they used Quester before.
// state.welcome: "login" while logging in from it, "done" when it has been answered.
export function initWelcome(ctx) {
  const { state, save, $ } = ctx;
  const dlg = $("#welcomeDlg"), btn = $("#startBtn");
  const synced = () => !!state.profile?.syncedAt;
  const set = (v) => {
    if (state.welcome === v) return;
    state.welcome = v;
    save();
  };
  function open() {
    // Logged in already: no login needed, so the first button starts right away.
    const inn = ctx.loggedIn();
    dlg.querySelector(".wgo").textContent = inn ? "Get started →" : "Log in with Discord and start →";
    dlg.querySelector('[data-welcome="local"]').hidden = inn;
    dlg.querySelector(".wbtns").classList.toggle("one", inn);
    dlg.querySelector(".wnote").hidden = inn;
    if (!dlg.open) dlg.showModal();
  }

  // The button in the header, as on damagecheck.it: a glowing "Get started!" until the quests are synced, then "Sync quests".
  const showButton = () => {
    btn.classList.toggle("start", !synced());
    btn.lastElementChild.textContent = synced() ? "Sync quests" : "Get started!";
  };
  ctx.onSyncDone = showButton;
  showButton();
  btn.onclick = () => (ctx.loggedIn() || synced() ? ctx.openProfile("sync") : open());

  dlg.addEventListener("click", (e) => {
    const a = e.target.closest("[data-welcome]")?.dataset.welcome;
    if (a === "login" && !ctx.loggedIn()) {
      set("login");
      ctx.login();
    } else if (a) {
      dlg.close();
      if (a !== "close") ctx.openProfile("sync");
    }
  });
  for (const ev of ["cancel", "close"]) dlg.addEventListener(ev, () => set("done"));

  ctx.openWelcome = open;

  // Logged in and the account's data is loaded, so it is known whether it ever synced.
  let ready = false;
  ctx.onAccountReady = () => {
    if (ready) return;
    ready = true;
    const asked = state.welcome === "login";
    if (synced() || asked) set("done");
    if (synced() || document.querySelector("dialog[open]")) return;
    if (asked) ctx.openProfile("sync");
    else if (state.welcome !== "done") open();
  };

  // Not logged in ("login" here means that logging in was cancelled).
  ctx.startWelcome = () => {
    if (!ctx.loggedIn() && !synced() && state.welcome !== "done") open();
  };
}
