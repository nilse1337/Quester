// "Log in with Discord": keeps your selection, done quests, done route steps, scanned
// quests, level and profile (job, quest log) in sync between devices, through the worker in worker/.

// The login worker (worker/, deployed by .github/workflows/deploy-worker.yml).
// For testing another worker: localStorage.setItem("quester.authUrl", "http://localhost:8787")
const AUTH_URL = localStorage.getItem("quester.authUrl") || "https://quester-auth.damagecheck.workers.dev";
const TOKEN = "quester.auth.v1";
const POLL_MS = 60_000;

export function initAccount(ctx) {
  const { $, esc } = ctx;
  let auth = JSON.parse(localStorage.getItem(TOKEN) || "null"); // {token, user, base, dirty: has changes the account does not have yet}
  let rev = 0; // counts local changes
  let pushT = null, busy = false, status = "";
  const keep = () => (auth ? localStorage.setItem(TOKEN, JSON.stringify(auth)) : localStorage.removeItem(TOKEN));

  // Back from Discord: #qauth=<token> (or "cancel").
  const m = location.hash.match(/^#qauth=([\w-]+)/);
  let fresh = false;
  if (m) {
    history.replaceState(null, "", location.pathname + location.search);
    if (m[1] !== "cancel") {
      auth = { token: m[1], user: null, base: 0 };
      keep();
      fresh = true;
    }
  }

  async function api(path, method = "GET", body) {
    const r = await fetch(AUTH_URL + path, {
      method,
      headers: { Authorization: `Bearer ${auth.token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status === 401) {
      auth = null;
      keep();
      render();
      throw new Error("logged out");
    }
    return r.json();
  }

  const uniq = (...lists) => [...new Set(lists.flat().filter(Boolean))];
  // First sync on a device: keep everything from both sides.
  function merge(local, remote) {
    const done = uniq(local.done, remote.done);
    return {
      selected: uniq(local.selected, remote.selected).filter((id) => !done.includes(id)),
      done,
      stepsDone: uniq(local.stepsDone, remote.stepsDone).slice(-2000),
      scanned: uniq(remote.scanned, local.scanned),
      level: Math.max(local.level || 1, remote.level || 1),
      profile: (local.profile?.at || 0) > (remote.profile?.at || 0) ? local.profile : remote.profile || local.profile || null,
    };
  }

  async function push() {
    if (!auth) return false;
    clearTimeout(pushT);
    pushT = null;
    busy = true;
    const at = rev;
    let ok = false;
    try {
      const r = await api("/data", "PUT", { data: ctx.syncData() });
      if (r.ok) {
        auth.base = r.updated;
        if (at === rev) auth.dirty = false;
        keep();
        ok = true;
        status = "Saved";
      } else status = "Could not save";
    } catch (e) {
      status = navigator.onLine ? "Could not save" : "Offline";
    } finally {
      busy = false;
      render();
    }
    return ok;
  }
  // Save right now; resolves to true when the Discord account has it.
  ctx.saveToAccount = push;
  ctx.accountUser = () => auth?.user || null;
  ctx.loggedIn = () => !!auth;
  ctx.login = () => (location.href = `${AUTH_URL}/login?return=${encodeURIComponent(location.origin + location.pathname)}`);
  // Called by the app after every local change.
  ctx.onSaved = () => {
    if (!auth || ctx.applying) return;
    clearTimeout(pushT);
    rev++;
    auth.dirty = true;
    keep();
    status = "Saving…";
    render();
    pushT = setTimeout(push, 1500);
  };

  async function pull(first) {
    if (!auth || busy) return;
    // An earlier save failed or the page was closed too soon: send it now.
    if (!first && auth.dirty && !pushT) {
      await push();
      if (!auth || auth.dirty) return;
    }
    busy = true;
    const at = rev;
    try {
      const me = await api("/me");
      auth.user = me.user;
      keep();
      if (first) {
        const r = await api("/data");
        const merged = r.data ? merge(ctx.syncData(), r.data) : ctx.syncData();
        ctx.applySynced(merged);
        busy = false;
        await push();
        status = r.data ? "Synced with your other devices" : "Saved to your account";
        if (fresh && (await ctx.dcAfterLogin())) return;
        fresh = false;
      } else if (me.updated > (auth.base || 0) && at === rev) {
        const r = await api("/data");
        if (at !== rev) return; // changed here in the meantime: that gets saved instead
        if (r.data) ctx.applySynced(r.data);
        auth.base = r.updated;
        keep();
        status = "Updated from your other device";
      }
      ctx.dcReady();
      ctx.onAccountReady?.();
    } catch (e) {
      if (auth) status = "Could not reach the login server";
    } finally {
      busy = false;
      render();
    }
  }

  // ---- header UI ----
  const box = document.createElement("div");
  box.className = "acct";
  $(".hdr-right").append(box);
  let menu = false;
  function render() {
    if (!auth) {
      box.innerHTML = `<button class="btn discord" data-acct="login" title="Log in with Discord: keep your quests in sync on every device" aria-label="Log in with Discord">${DISCORD_ICON}</button>`;
      return;
    }
    const u = auth.user || { name: "…" };
    box.innerHTML = `<button class="btn acct-me" data-acct="menu" title="${esc(u.name)}: ${esc(status || "Logged in")}" aria-label="Your account">${u.avatar ? `<img alt="" src="${esc(u.avatar)}">` : DISCORD_ICON}${pushT || busy ? `<i class="dot busy"></i>` : `<i class="dot"></i>`}</button>
      ${menu ? `<div class="acct-menu panel"><b>${esc(u.name)}</b><div class="muted small">${esc(status || "Your quests are saved to your Discord account.")}</div>
        <button class="btn small primary" data-acct="profile">👤 My Profile</button>
        <button class="btn small" data-acct="sync">🔄 Sync now</button><button class="btn small ghost" data-acct="logout">Log out</button></div>` : ""}`;
  }
  box.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-acct]")?.dataset.acct;
    if (a === "login") ctx.login();
    if (a === "menu") (menu = !menu), render();
    if (a === "profile") {
      menu = false;
      render();
      ctx.openProfile();
    }
    if (a === "sync") {
      menu = false;
      await push();
      await pull(false);
    }
    if (a === "logout") {
      menu = false;
      if (pushT) await push();
      try {
        await api("/logout", "POST");
      } catch {}
      await ctx.dcLogout();
      auth = null;
      keep();
      render();
    }
  });
  document.addEventListener("click", (e) => {
    if (menu && !e.composedPath().includes(box)) (menu = false), render();
  });

  render();
  if (auth) pull(fresh || !auth.base);
  setInterval(() => !document.hidden && pull(false), POLL_MS);
  document.addEventListener("visibilitychange", () => !document.hidden && pull(false));
}

const DISCORD_ICON = `<svg class="dc-ico" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.3a18.4 18.4 0 0 0-5.6 0L8.6 3a19.7 19.7 0 0 0-4.9 1.4C.6 9 -.3 13.6.1 18.1a19.9 19.9 0 0 0 6 3l1.3-2.1a12.9 12.9 0 0 1-2-1l.5-.4a14.2 14.2 0 0 0 12.2 0l.5.4a12.9 12.9 0 0 1-2 1l1.3 2.1a19.8 19.8 0 0 0 6-3c.5-5.2-.8-9.8-3.6-13.7ZM8 15.3c-1.2 0-2.2-1.1-2.2-2.4S6.8 10.5 8 10.5s2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z"/></svg>`;
