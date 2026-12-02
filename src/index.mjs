import { githubAuth, isAdministrator, sessionUser } from "./github-auth.mjs";
import { readTraining, writeTraining } from "./trainer/service.mjs";

function send(body, status = 200, headers = {}) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", ...headers },
  });
}

async function training(request, env, url) {
  const user = await sessionUser(request, env);
  if (request.method === "GET") {
    const result = await readTraining(env.DB, user, Boolean(user && isAdministrator(env, user.githubId)), url);
    return send(result.body, result.status);
  }
  if (request.method !== "POST") return send({ error: "invalid" }, 405, { Allow: "GET, POST" });
  if (request.headers.get("origin") !== url.origin) return send({ error: "restricted" }, 403);
  if (!user) return send({ error: "sign-in" }, 401);
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    return send({ error: "invalid" }, 415);
  }
  if (Number(request.headers.get("content-length")) > 4096) return send({ error: "invalid" }, 413);
  let input;
  try {
    const text = await request.text();
    if (text.length > 4096) return send({ error: "invalid" }, 413);
    input = JSON.parse(text);
  } catch {
    return send({ error: "invalid" }, 400);
  }
  const result = await writeTraining(env.DB, user, input);
  return send(result.body, result.status);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/trainer") {
      try {
        return await training(request, env, url);
      } catch (error) {
        console.error("Trainer data request failed", error instanceof Error ? error.name : "Error");
        return send({ error: "unavailable" }, 503);
      }
    }
    if (url.pathname.startsWith("/auth/")) {
      try {
        return await githubAuth(request, env, url);
      } catch (error) {
        console.error("Trainer authentication failed", error instanceof Error ? error.name : "Error");
        return new Response(null, {
          status: 303,
          headers: { Location: "/?login_error=service", "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
        });
      }
    }
    return env.ASSETS.fetch(request);
  },
};
