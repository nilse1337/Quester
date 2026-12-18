// Quester login + sync: a Cloudflare Worker.
//
//   GET    /login?return=<url>   start "Log in with Discord"
//   GET    /callback             Discord sends the user back here; we send them to <url>#qauth=<token>
//   GET    /me                   {ok, user, updated}
//   GET    /data                 {ok, data, updated}
//   PUT    /data   {data}        save; {ok, updated}
//   POST   /logout               end this session
//   DELETE /account              delete everything stored for this user
//
// Bindings (wrangler.toml / GitHub Action): KV namespace DATA; vars ALLOWED_ORIGINS;
// secrets DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET.

const SESSION_DAYS = 90;
const MAX_BYTES = 300_000;

const rand = () => {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const allowed = (env) => (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);

function cors(req, env) {
  const o = req.headers.get("Origin");
  const h = { "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, PUT, POST, DELETE, OPTIONS", Vary: "Origin" };
  if (o && allowed(env).includes(o)) h["Access-Control-Allow-Origin"] = o;
  return h;
}
const json = (req, env, body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors(req, env) } });

// Only send people back to the Quester site itself.
function safeReturn(env, url) {
  try {
    const u = new URL(url);
    return allowed(env).includes(u.origin) ? `${u.origin}${u.pathname}${u.search}` : null;
  } catch {
    return null;
  }
}

async function session(req, env) {
  const m = (req.headers.get("Authorization") || "").match(/^Bearer ([\w-]{20,})$/);
  if (!m) return null;
  const s = await env.DATA.get(`sess:${m[1]}`, "json");
  return s ? { ...s, token: m[1] } : null;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req, env) });

    if (path === "/login" && req.method === "GET") {
      const back = safeReturn(env, url.searchParams.get("return") || "");
      if (!back) return new Response("Unknown return address", { status: 400 });
      const state = rand();
      await env.DATA.put(`state:${state}`, back, { expirationTtl: 600 });
      const q = new URLSearchParams({
        client_id: env.DISCORD_CLIENT_ID,
        redirect_uri: `${url.origin}/callback`,
        response_type: "code",
        scope: "identify",
        state,
        prompt: "none",
      });
      return Response.redirect(`https://discord.com/oauth2/authorize?${q}`, 302);
    }

    if (path === "/callback" && req.method === "GET") {
      const state = url.searchParams.get("state") || "";
      const back = state && (await env.DATA.get(`state:${state}`));
      if (!back) return new Response("Login expired, please try again.", { status: 400 });
      await env.DATA.delete(`state:${state}`);
      const code = url.searchParams.get("code");
      if (!code) return Response.redirect(`${back}#qauth=cancel`, 302);
      const tok = await fetch("https://discord.com/api/oauth2/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: env.DISCORD_CLIENT_ID,
          client_secret: env.DISCORD_CLIENT_SECRET,
          grant_type: "authorization_code",
          code,
          redirect_uri: `${url.origin}/callback`,
        }),
      }).then((r) => r.json());
      if (!tok.access_token) return Response.redirect(`${back}#qauth=cancel`, 302);
      const me = await fetch("https://discord.com/api/users/@me", { headers: { Authorization: `Bearer ${tok.access_token}` } }).then((r) => r.json());
      if (!me.id) return Response.redirect(`${back}#qauth=cancel`, 302);
      const user = {
        id: me.id,
        name: me.global_name || me.username,
        avatar: me.avatar ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=64` : null,
      };
      const token = rand();
      await env.DATA.put(`sess:${token}`, JSON.stringify(user), { expirationTtl: SESSION_DAYS * 86400 });
      return Response.redirect(`${back}#qauth=${token}`, 302);
    }

    const s = await session(req, env);
    if (!s) return json(req, env, { ok: false, error: "not logged in" }, 401);
    const user = { id: s.id, name: s.name, avatar: s.avatar };

    if (path === "/me" && req.method === "GET") {
      const meta = await env.DATA.getWithMetadata(`data:${s.id}`, "text");
      return json(req, env, { ok: true, user, updated: meta.metadata?.updated || 0 });
    }
    if (path === "/data" && req.method === "GET") {
      const r = await env.DATA.getWithMetadata(`data:${s.id}`, "json");
      return json(req, env, { ok: true, user, data: r.value || null, updated: r.metadata?.updated || 0 });
    }
    if (path === "/data" && req.method === "PUT") {
      const text = await req.text();
      if (text.length > MAX_BYTES) return json(req, env, { ok: false, error: "too large" }, 413);
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        return json(req, env, { ok: false, error: "bad json" }, 400);
      }
      if (!body || typeof body.data !== "object") return json(req, env, { ok: false, error: "no data" }, 400);
      const updated = Date.now();
      await env.DATA.put(`data:${s.id}`, JSON.stringify(body.data), { metadata: { updated } });
      return json(req, env, { ok: true, updated });
    }
    if (path === "/logout" && req.method === "POST") {
      await env.DATA.delete(`sess:${s.token}`);
      return json(req, env, { ok: true });
    }
    if (path === "/account" && req.method === "DELETE") {
      await env.DATA.delete(`data:${s.id}`);
      await env.DATA.delete(`sess:${s.token}`);
      return json(req, env, { ok: true });
    }
    return json(req, env, { ok: false, error: "not found" }, 404);
  },
};
