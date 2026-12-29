// Takes the character over from damagecheck.it: name, picture, level, job, stats and equipment.
// damagecheck-auth lets this site log in with the same Discord account; Quester only reads there.
// The login and the last character stay in this browser; which character is followed is part of
// the profile, so that is kept on the Discord account.
import { characters, takeOver } from "./dc-character.js";

// For testing another worker: localStorage.setItem("quester.dcUrl", "http://localhost:8788")
export const DC_URL = localStorage.getItem("quester.dcUrl") || "https://damagecheck-auth.damagecheck.workers.dev";
const SITE = "https://damagecheck.it/";
const STORE = "quester.dc.v1";
const POLL_MS = 5 * 60_000;

export function initDamageCheck(ctx) {
  const { state, save, setLevel, esc, fmt } = ctx;
  // {token, uid: Quester's Discord id it belongs to, updated, chars, off: true when disconnected or cancelled}
  let dc = JSON.parse(localStorage.getItem(STORE) || "null") || {};
  let busy = false, error = "";
  const keep = () => {
    try {
      localStorage.setItem(STORE, JSON.stringify(dc));
    } catch {
      // Storage is full: go without the pictures.
      localStorage.setItem(STORE, JSON.stringify({ ...dc, chars: dc.chars?.map((c) => ({ ...c, pic: null })), updated: 0 }));
    }
  };

  // Back from damagecheck's login: #dcauth=<token> (or "cancel").
  const m = location.hash.match(/^#dcauth=([\w-]+)/);
  if (m) {
    history.replaceState(null, "", location.pathname + location.search);
    if (m[1] === "cancel") dc = { off: true };
    else dc = { token: m[1] };
    keep();
  }

  async function api(path, method = "GET") {
    const r = await fetch(DC_URL + path, { method, headers: { Authorization: `Bearer ${dc.token}` } });
    if (r.status === 401) {
      dc = { chars: dc.chars, uid: dc.uid };
      keep();
      throw new Error("Your Damage Check login has expired. Connect again to keep your character up to date.");
    }
    const j = await r.json();
    if (!j.ok) throw new Error("Damage Check could not be read. Quester tries again by itself.");
    return j;
  }

  const followed = () => dc.chars?.find((c) => c.key === state.profile?.dc?.key) || dc.chars?.[0] || null;

  function apply(picked) {
    const char = followed();
    if (!char) return;
    const p = (state.profile ||= { job: "", log: [], syncedAt: 0, at: 0 });
    const next = { key: char.key, lv: char.level, job: char.job };
    const change = takeOver(char, p.dc, { level: state.level, job: p.job }, picked);
    if (JSON.stringify(p.dc) !== JSON.stringify(next) || change.job) {
      Object.assign(p, change.job ? { job: change.job } : {}, { dc: next, at: Date.now() });
      save();
    }
    if (change.level) setLevel(change.level);
  }

  async function load() {
    const me = ctx.accountUser?.();
    if (!dc.token || !me || busy) return;
    busy = true;
    error = "";
    try {
      const r = await api("/me");
      // Another Discord account than the one logged in here: not this user's character.
      if (r.user?.id && String(r.user.id) !== String(me.id)) {
        dc = { off: true };
        keep();
        throw new Error("Damage Check is logged in with another Discord account. Connect again with the account you use here.");
      }
      if (!dc.chars || r.updated !== dc.updated) {
        const d = await api("/data");
        Object.assign(dc, { chars: characters(d.data), updated: d.updated });
      }
      dc.uid = me.id;
      keep();
      apply();
    } catch (e) {
      error = e instanceof TypeError ? "Damage Check could not be reached. Quester tries again by itself." : e.message;
    } finally {
      busy = false;
      ctx.onProfileChanged?.();
    }
  }

  const connect = () => (location.href = `${DC_URL}/login?return=${encodeURIComponent(location.origin + location.pathname)}`);
  async function forget(off) {
    if (dc.token) await api("/logout", "POST").catch(() => {});
    dc = off ? { off: true } : {};
    error = "";
    off ? keep() : localStorage.removeItem(STORE);
  }

  // Right after logging in to Quester: go on to damagecheck's login, which needs no click when it
  // was used before. Resolves to true when the page is leaving.
  ctx.dcAfterLogin = async () => {
    if (dc.token || dc.off) return false;
    try {
      await fetch(`${DC_URL}/me`); // only leave when it can be reached
    } catch {
      return false;
    }
    connect();
    return true;
  };
  // The account is known (again): called after every sync with the Quester account.
  ctx.dcReady = () => {
    if (dc.uid && dc.uid !== ctx.accountUser()?.id) dc = {}, localStorage.removeItem(STORE);
    if (!loaded) (loaded = true), load();
  };
  let loaded = false;
  ctx.dcLogout = () => ((loaded = false), forget(!!dc.off)); // disconnected stays disconnected
  setInterval(() => !document.hidden && load(), POLL_MS);
  let last = Date.now();
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || Date.now() - last < 30_000) return;
    last = Date.now();
    load();
  });

  // Feedback about Quester (feedback.js) is kept there too. Works without a login; with one it is
  // linked to the account, so the admin can write back.
  ctx.dcFeedback = async ({ part, msg }) => {
    const me = ctx.accountUser?.(), c = ctx.dcCharacter();
    const r = await fetch(`${DC_URL}/suggest`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(me && dc.token ? { Authorization: `Bearer ${dc.token}` } : {}) },
      body: JSON.stringify({ app: "quester", part, msg, from: me?.name || "", char: c ? [c.name, c.job, c.level && `Lv ${c.level}`].filter(Boolean).join(" · ") : "" }),
    });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || "not sent");
  };

  // For the character block (dchead.js): the login, and with all everything damagecheck.it saved for the account.
  ctx.dcSaved = async (all) => (ctx.loggedIn() && dc.token ? { token: dc.token, data: all ? (await api("/data")).data : null } : null);

  // ---- in My Profile ----
  ctx.dcCharacter = () => (ctx.loggedIn() ? followed() : null);
  ctx.dcCard = () => {
    if (!ctx.loggedIn()) return "";
    const note = error ? `<div class="note" role="status">${esc(error)}</div>` : "";
    const btn = `<button class="btn primary" data-dc="connect">🔗 Connect Damage Check</button>`;
    const c = followed();
    if (!dc.token && !c)
      return `<div class="dc-card"><b>Damage Check</b><div class="note">Take your character over from damagecheck.it: level, job, stats and equipment. Quester keeps it up to date.</div>${note}<div class="row">${btn}</div></div>`;
    const off = `<button class="btn small ghost" data-dc="off">Disconnect</button>`;
    if (!c)
      return `<div class="dc-card"><b>Damage Check</b>${note || `<div class="note">${dc.chars ? "Connected, but there is no character on your Damage Check account yet. Add one there and it shows up here." : "Loading your character…"}</div>`}<div class="row"><a class="btn small" href="${SITE}" target="_blank" rel="noopener">Open Damage Check ↗</a>${off}</div></div>`;
    const s = c.stats;
    const has = (...v) => v.every((x) => x !== null);
    const rows = [
      ["STR", s.str], ["DEX", s.dex], ["INT", s.int], ["LUK", s.luk],
      ["Attack", has(s.atkMin, s.atkMax) ? `${fmt(s.atkMin)} – ${fmt(s.atkMax)}` : null], ["Magic", s.magic], ["Accuracy", s.acc],
      ["Crit rate", has(s.critRate) ? `${s.critRate}%` : null], ["Crit damage", has(s.critDmg) ? `${s.critDmg}%` : null], ["Fame", c.fame],
    ].filter(([, v]) => v !== null);
    return `<div class="dc-card">
      <div class="dc-head">${c.pic ? `<img alt="" src="${esc(c.pic)}">` : ""}<div><b class="dc-name">${esc(c.name)}</b>
        <div>${esc([c.level && `Lv ${c.level}`, c.job, c.world].filter(Boolean).join(" · "))}</div>${c.exp === null ? "" : `<div class="muted small">${c.exp}% EXP</div>`}</div>
        ${dc.chars.length > 1 ? `<label class="field">Character <select data-dcchar>${dc.chars.map((x) => `<option value="${esc(x.key)}" ${x === c ? "selected" : ""}>${esc(x.name)}${x.level ? ` (Lv ${x.level})` : ""}</option>`).join("")}</select></label>` : ""}</div>
      <div class="dc-stats">${rows.map(([k, v]) => `<div><small>${k}</small><b>${esc(typeof v === "number" ? fmt(v) : v)}</b></div>`).join("")}</div>
      ${c.gear.length ? `<details><summary>Equipment <span class="muted">${c.gear.length}</span></summary>${c.gear.map((g) => `<div class="dc-gear"><small>${g.slot}</small><span>${esc(g.name)}${g.plus ? ` (+${g.plus})` : ""}${g.stats ? `<small>${esc(g.stats)}</small>` : ""}</span></div>`).join("")}</details>` : ""}
      ${note}<div class="row">${dc.token ? "" : btn}<a class="btn small" href="${SITE}" target="_blank" rel="noopener">Open Damage Check ↗</a>${off}</div></div>`;
  };
  document.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-dc]")?.dataset.dc;
    if (a === "connect") connect();
    if (a === "off") {
      await forget(true);
      ctx.onProfileChanged?.();
    }
  });
  document.addEventListener("change", (e) => {
    if (!e.target.matches("[data-dcchar]")) return;
    (state.profile ||= { job: "", log: [], syncedAt: 0, at: 0 }).dc = { key: e.target.value };
    apply(true);
    ctx.onProfileChanged?.();
  });
}
