// First visit: a welcome like on damagecheck.it that leads straight to "Sync quests".
// state.welcome: "open" until it is answered, "login" while logging in from it, then "seen".
export function initWelcome(ctx) {
  const { state, done, save, $ } = ctx;
  const dlg = $("#welcomeDlg"), btn = $("#startBtn");
  const synced = () => !!state.profile?.syncedAt;
  const set = (v) => {
    state.welcome = v;
    save();
  };

  // "Get started!" stays in the header until the quests are synced.
  const showButton = () => (btn.hidden = synced());
  ctx.onSyncDone = showButton;
  showButton();
  btn.onclick = () => (ctx.loggedIn() ? ctx.openProfile("sync") : dlg.showModal());

  dlg.addEventListener("click", (e) => {
    const a = e.target.closest("[data-welcome]")?.dataset.welcome;
    if (a === "login") {
      set("login");
      ctx.login();
    }
    if (a === "local") {
      dlg.close();
      ctx.openProfile("sync");
    }
    if (a === "close") dlg.close();
  });
  for (const ev of ["cancel", "close"]) dlg.addEventListener(ev, () => set("seen"));

  // Back from Discord with the account's data loaded. An account that never synced starts now.
  ctx.onLoggedIn = () => {
    const asked = state.welcome === "login";
    if (state.welcome !== "seen") set("seen");
    if (!synced() && (asked || !done.size)) ctx.openProfile("sync");
  };

  // Called once the login is known. "login" without being logged in: it was cancelled.
  ctx.startWelcome = () => {
    if (["open", "login"].includes(state.welcome) && !ctx.loggedIn() && !synced()) dlg.showModal();
  };
}
