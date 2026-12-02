import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "vm";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

function loadAuth() {
  const storage = memoryStorage();
  const sandbox = {
    console,
    TextEncoder,
    crypto: webcrypto,
    localStorage: storage,
    AUTH_CONFIG: { provider: "local" },
  };
  sandbox.window = sandbox;
  vm.runInNewContext(readFileSync(new URL("../js/auth.js", import.meta.url), "utf8"), sandbox);
  return { auth: sandbox.TrainerAuth, storage };
}

const profile = {
  name: "Айнура",
  surname: "Сатыбалдиева",
  school: "Бишкек, №1 мектеп",
  subject: "Тарых",
  email: "Ainura@school.kg",
  password: "syrsos123",
  confirm: "syrsos123",
};

test("registration stores a salted hash and opens a session", async () => {
  const { auth, storage } = loadAuth();
  const result = await auth.register(profile);
  assert.equal(result.ok, true);
  assert.equal(result.user.email, "ainura@school.kg");
  assert.equal(result.user.password, undefined);
  const saved = JSON.parse(storage.getItem("taryh-auth-users-v1"));
  assert.equal(saved[0].password, undefined);
  assert.equal(saved[0].hash.length, 64);
  assert.notEqual(saved[0].hash, profile.password);
  assert.equal(auth.currentUser().name, "Айнура");
});

test("login rejects a wrong password and accepts the right one", async () => {
  const { auth } = loadAuth();
  await auth.register(profile);
  await auth.logout();
  const wrong = await auth.login(profile.email, "baska-soz");
  assert.equal(wrong.ok, false);
  assert.match(wrong.errors.form, /туура эмес/);
  assert.equal(auth.currentUser(), null);
  const right = await auth.login(" ainura@school.kg ", profile.password);
  assert.equal(right.ok, true);
  assert.equal(auth.currentUser().surname, "Сатыбалдиева");
});

test("duplicate email and short password are explained in Kyrgyz", async () => {
  const { auth } = loadAuth();
  await auth.register(profile);
  const again = await auth.register(profile);
  assert.match(again.errors.email, /катталган/);
  const short = await auth.register({ ...profile, email: "b@school.kg", password: "123", confirm: "123" });
  assert.match(short.errors.password, /8 белги/);
});
