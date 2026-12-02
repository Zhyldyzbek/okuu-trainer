const callbackPath = "/auth/github/callback";
const loginCookie = "__Host-trainer-oauth";
const sessionCookie = "__Host-trainer-session";
const sessionSeconds = 7 * 24 * 60 * 60;
const randomKey = /^[a-f0-9]{64}$/;
const numericId = /^[1-9][0-9]*$/;
const githubLogin = /^[a-z0-9-]+(?:\[bot\])?$/i;

const encoder = new TextEncoder();

function hex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

function random() {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

async function sha256(value) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

function getCookie(request, name) {
  const prefix = name + "=";
  return (request.headers.get("cookie") || "").split(";").map(item => item.trim())
    .find(item => item.startsWith(prefix))?.slice(prefix.length) || "";
}

function cookie(name, value, seconds) {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${seconds}`;
}

function redirect(destination, cookies = []) {
  const headers = new Headers({
    Location: destination,
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
  });
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(null, { status: 303, headers });
}

function errorRedirect(reason) {
  return redirect("/?login_error=" + reason, [cookie(loginCookie, "", 0)]);
}

function returnPath(value) {
  // The trainer uses hash navigation, so only its root and fragment are needed.
  return /^\/(?:#[a-zA-Z0-9/%_-]{0,180})?$/.test(value || "") ? value : "/";
}

export function isAdministrator(env, id) {
  return numericId.test(id) && env.TRAINER_ADMIN_GITHUB_ID?.trim() === id;
}

function allowed(env, id) {
  if (isAdministrator(env, id)) return true;
  return (env.TRAINER_GITHUB_PARTICIPANTS || "").split(/[\s,]+/).includes(id);
}

export async function sessionUser(request, env) {
  const secret = getCookie(request, sessionCookie);
  if (!randomKey.test(secret)) return null;
  const row = await env.DB.prepare(`
    SELECT github_id, login, full_name FROM trainer_sessions WHERE secret_hash = ? AND expires_at > ?
  `).bind(hex(await sha256(secret)), Date.now()).first();
  if (!row || !allowed(env, row.github_id)) return null;
  return {
    userId: "github:" + row.github_id,
    githubId: row.github_id,
    account: "@" + row.login,
    fullName: row.full_name,
  };
}

export async function githubAuth(request, env, url) {
  if (url.pathname === "/auth/logout") {
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
    if (request.headers.get("origin") !== url.origin) return new Response(null, { status: 403 });
    const secret = getCookie(request, sessionCookie);
    if (randomKey.test(secret)) {
      await env.DB.prepare("DELETE FROM trainer_sessions WHERE secret_hash = ?").bind(hex(await sha256(secret))).run();
    }
    return redirect("/", [cookie(sessionCookie, "", 0)]);
  }
  if (url.pathname !== "/auth/github" && url.pathname !== callbackPath) return new Response(null, { status: 404 });
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });

  if (env.APP_ORIGIN !== url.origin || !env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET ||
      !numericId.test(env.TRAINER_ADMIN_GITHUB_ID?.trim() || "")) {
    return errorRedirect("setup");
  }
  const redirectUri = env.APP_ORIGIN + callbackPath;
  if (url.pathname === "/auth/github") {
    const state = random();
    const verifier = random();
    const digest = await sha256(verifier);
    const challenge = btoa(String.fromCharCode(...digest)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const next = returnPath(url.searchParams.get("return_to"));
    const github = new URL("https://github.com/login/oauth/authorize");
    github.search = new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID,
      redirect_uri: redirectUri,
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    return redirect(github.href, [cookie(loginCookie, [state, verifier, encodeURIComponent(next)].join(":"), 600)]);
  }

  const [state, verifier, encodedNext] = getCookie(request, loginCookie).split(":");
  const code = url.searchParams.get("code");
  if (!randomKey.test(state || "") || !randomKey.test(verifier || "") || url.searchParams.get("state") !== state ||
      !code || code.length > 256) {
    return errorRedirect("state");
  }
  const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
    }),
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
  });
  const tokenResult = await tokenResponse.json().catch(() => ({}));
  if (tokenResult.error === "incorrect_client_credentials") return errorRedirect("credentials");
  if (tokenResult.error === "redirect_uri_mismatch") return errorRedirect("callback");
  if (tokenResult.error === "unverified_user_email") return errorRedirect("email");
  if (tokenResult.error === "bad_verification_code") return errorRedirect("state");
  const token = tokenResult.access_token;
  if (!tokenResponse.ok || typeof token !== "string" || !token) return errorRedirect("github");
  const profileResponse = await fetch("https://api.github.com/user", {
    headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + token, "User-Agent": "okuu-trainer" },
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
  });
  if (!profileResponse.ok) return errorRedirect("github");
  const profile = await profileResponse.json();
  if (!Number.isSafeInteger(profile.id) || profile.id <= 0 || typeof profile.login !== "string" || !githubLogin.test(profile.login)) {
    return errorRedirect("github");
  }
  const id = String(profile.id);
  if (!allowed(env, id)) return errorRedirect("invite");
  const next = returnPath(decodeURIComponent(encodedNext || "/"));
  const secret = random();
  const previous = getCookie(request, sessionCookie);
  const now = Date.now();
  const statements = [env.DB.prepare("DELETE FROM trainer_sessions WHERE expires_at <= ?").bind(now)];
  if (randomKey.test(previous)) {
    statements.push(env.DB.prepare("DELETE FROM trainer_sessions WHERE secret_hash = ?").bind(hex(await sha256(previous))));
  }
  statements.push(env.DB.prepare(`
    INSERT INTO trainer_sessions (secret_hash, github_id, login, full_name, expires_at) VALUES (?, ?, ?, ?, ?)
  `).bind(hex(await sha256(secret)), id, profile.login, String(profile.name || profile.login).slice(0, 90), now + sessionSeconds * 1000));
  statements.push(env.DB.prepare("UPDATE trainer_profiles SET account = ? WHERE user_id = ?")
    .bind("@" + profile.login, "github:" + id));
  try {
    await env.DB.batch(statements);
  } catch (error) {
    console.error("Trainer could not store the session", error instanceof Error ? error.name : "Error");
    return errorRedirect("storage");
  }
  return redirect(next, [cookie(loginCookie, "", 0), cookie(sessionCookie, secret, sessionSeconds)]);
}
