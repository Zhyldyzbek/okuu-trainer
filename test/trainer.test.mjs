import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import worker from "../src/index.mjs";

test("GitHub identities, participant access, and tracked quiz results", async t => {
  const origin = "https://trainer.example.test";
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const file of ["0001_training.sql", "0002_github_accounts.sql"]) {
    db.exec(readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"));
  }
  db.exec("PRAGMA foreign_keys = ON");
  const env = {
    APP_ORIGIN: origin,
    GITHUB_CLIENT_ID: "mock-client",
    GITHUB_CLIENT_SECRET: "mock-secret",
    TRAINER_ADMIN_GITHUB_ID: "100",
    TRAINER_GITHUB_PARTICIPANTS: "200,300",
    DB: {
      prepare(sql) {
        const statement = db.prepare(sql);
        return {
          bind(...params) {
            return {
              first: async () => statement.get(...params) ?? null,
              all: async () => ({ results: statement.all(...params) }),
              run: async () => statement.run(...params),
            };
          },
        };
      },
      async batch(statements) {
        db.exec("BEGIN");
        try {
          for (const statement of statements) await statement.run();
          db.exec("COMMIT");
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
      },
    },
  };
  const call = (path, cookie = "", init = {}, bindings = env) => {
    const headers = new Headers(init.headers);
    if (cookie) headers.set("cookie", cookie);
    return worker.fetch(new Request(origin + path, { ...init, headers }), bindings);
  };
  const api = (query, cookie) => call("/api/trainer" + query, cookie);
  const post = (input, cookie, requestOrigin = origin) => call("/api/trainer", cookie, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: requestOrigin },
    body: JSON.stringify(input),
  });
  const getCookie = (result, prefix) => result.headers.getSetCookie().find(item => item.startsWith(prefix))?.split(";")[0];
  const profiles = {
    teacher: { id: 100, login: "teacher", name: "Тест Мугалим" },
    learner: { id: 200, login: "learner", name: "Тест Катышуучу" },
    other: { id: 300, login: "other", name: "Тест Башка" },
    stranger: { id: 400, login: "stranger" },
  };
  const challenges = new Map();
  const usedCodes = new Set();
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.redirect, "manual");
    if (url === "https://github.com/login/oauth/access_token") {
      const code = init.body.get("code");
      if (usedCodes.has(code)) return Response.json({ error: "bad_verification_code" });
      const challenge = createHash("sha256").update(init.body.get("code_verifier")).digest("base64url");
      assert.equal(challenge, challenges.get(code));
      assert.equal(init.body.get("redirect_uri"), origin + "/auth/github/callback");
      usedCodes.add(code);
      return Response.json({ access_token: "test-bearer-" + code });
    }
    assert.equal(url, "https://api.github.com/user");
    const login = init.headers.Authorization.slice("Bearer test-bearer-".length);
    return Response.json(profiles[login]);
  });
  async function authenticate(login, next = "/#reports", replaceState = false) {
    const start = await call("/auth/github?return_to=" + encodeURIComponent(next));
    assert.equal(start.status, 303);
    const github = new URL(start.headers.get("Location"));
    assert.equal(github.origin, "https://github.com");
    assert.equal(github.searchParams.get("code_challenge_method"), "S256");
    assert.equal(github.searchParams.has("scope"), false);
    challenges.set(login, github.searchParams.get("code_challenge"));
    const cookie = getCookie(start, "__Host-trainer-oauth");
    const state = replaceState ? "wrong" : github.searchParams.get("state");
    return call("/auth/github/callback?" + new URLSearchParams({ code: login, state }), cookie);
  }

  assert.deepEqual(await (await api("")).json(), { user: null });
  assert.equal((await api("?view=participants")).status, 401);
  const unconfigured = await call("/auth/github", "", {}, { ...env, GITHUB_CLIENT_SECRET: "" });
  assert.equal(unconfigured.headers.get("Location"), "/?login_error=setup");
  const csrf = await authenticate("learner", "/", true);
  assert.equal(csrf.headers.get("Location"), "/?login_error=state");
  assert.equal(usedCodes.size, 0);
  const denied = await authenticate("stranger");
  assert.equal(denied.headers.get("Location"), "/?login_error=invite");
  assert.equal(getCookie(denied, "__Host-trainer-session"), undefined);
  const teacherAuth = await authenticate("teacher");
  assert.equal(teacherAuth.headers.get("Location"), "/#reports");
  const teacher = getCookie(teacherAuth, "__Host-trainer-session");
  assert.match(teacherAuth.headers.getSetCookie().find(item => item.startsWith(teacher)), /HttpOnly; Secure; SameSite=Lax/);
  assert.notEqual(db.prepare("SELECT secret_hash FROM trainer_sessions").get().secret_hash, teacher.split("=")[1]);
  const learnerAuth = await authenticate("learner", "//somewhere.example.test");
  assert.equal(learnerAuth.headers.get("Location"), "/");
  const learner = getCookie(learnerAuth, "__Host-trainer-session");
  const other = getCookie(await authenticate("other"), "__Host-trainer-session");
  assert.equal((await api("?view=participants", learner)).status, 403);
  assert.equal((await api("?view=report&user=github:200", other)).status, 403);
  assert.equal((await post({ type: "profile", name: "Тест Катышуучу" }, learner, "https://elsewhere.example.test")).status, 403);
  assert.equal((await post({ type: "profile", name: "Тест Катышуучу" }, learner)).status, 200);

  const catalog = await (await api("", learner)).json();
  assert.equal(Object.values(catalog.lectures).flat().length, 12);
  const quiz = catalog.subjects[0];
  const lectureId = catalog.lectures[quiz.id][0].id;
  const opened = await (await post({ type: "lecture", lectureId, completed: false }, learner)).json();
  assert.equal(opened.reading.completed_at, null);
  const completed = await (await post({ type: "lecture", lectureId, completed: true }, learner)).json();
  assert.ok(completed.reading.completed_at);

  const id = crypto.randomUUID();
  const start = await (await post({ type: "start", quizId: quiz.id, id }, learner)).json();
  assert.equal(start.questions.length, 10);
  assert.equal("correct" in start.questions[0], false);
  const questions = JSON.parse(db.prepare("SELECT questions FROM trainer_attempts WHERE id = ?").get(id).questions);
  let attempt;
  for (const [position, item] of questions.entries()) {
    const selected = position === 0 ? (item.correct + 1) % item.answers.length : item.correct;
    attempt = await (await post({ type: "answer", id, position, selected }, learner)).json();
  }
  assert.deepEqual(attempt.result, { score: 9, total: 10 });
  await post({ type: "start", quizId: quiz.id, id: crypto.randomUUID() }, learner);
  const dashboard = await (await api("?view=participants&search=@learner", teacher)).json();
  assert.equal(dashboard.items.length, 1);
  assert.equal(dashboard.items[0].last_score, "9/10");
  assert.equal(dashboard.items[0].lectures_completed, 1);
  assert.equal(dashboard.items[0].attempts_completed, 1);
  assert.equal(dashboard.items[0].attempts_started, 2);
  const report = await (await api("?view=report&user=github:200", teacher)).json();
  const mistakes = report.attempts.find(row => row.id === id).mistakes;
  assert.equal(mistakes.length, 1);
  assert.notEqual(mistakes[0].selected, mistakes[0].correct);

  const revoke = { ...env, TRAINER_GITHUB_PARTICIPANTS: "300" };
  const revoked = await call("/api/trainer?view=report", learner, {}, revoke);
  assert.equal(revoked.status, 401);
  const logout = await call("/auth/logout", learner, { method: "POST", headers: { Origin: origin } });
  assert.equal(logout.status, 303);
  assert.equal((await api("?view=report", learner)).status, 401);
});
