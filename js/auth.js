"use strict";

(function (root) {
  const USERS_KEY = "taryh-auth-users-v1";
  const SESSION_KEY = "taryh-auth-session-v1";
  const SUBJECTS = ["Тарых", "Кыргызстан тарыхы", "Дүйнө тарыхы", "Башталгыч класс", "Башка"];
  const listeners = new Set();

  function emit() {
    const user = api.currentUser();
    listeners.forEach((listener) => listener(user));
  }

  function storage() {
    return root.localStorage;
  }

  function readUsers() {
    try {
      const value = JSON.parse(storage().getItem(USERS_KEY) || "[]");
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }

  function writeUsers(users) {
    storage().setItem(USERS_KEY, JSON.stringify(users));
  }

  function bytesToHex(buffer) {
    return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  async function sha256(text) {
    const data = new TextEncoder().encode(text);
    return bytesToHex(await root.crypto.subtle.digest("SHA-256", data));
  }

  function randomHex(size) {
    const bytes = new Uint8Array(size);
    root.crypto.getRandomValues(bytes);
    return bytesToHex(bytes);
  }

  function publicUser(record) {
    if (!record) return null;
    return {
      id: record.id,
      name: record.name,
      surname: record.surname,
      school: record.school,
      subject: record.subject,
      email: record.email,
    };
  }

  function normalizeEmail(email) {
    return String(email || "").trim().toLowerCase();
  }

  function validateRegistration(input) {
    const errors = {};
    const name = String(input.name || "").trim();
    const surname = String(input.surname || "").trim();
    const school = String(input.school || "").trim();
    const subject = String(input.subject || "").trim();
    const email = normalizeEmail(input.email);
    const password = String(input.password || "");
    const confirm = String(input.confirm || "");
    if (name.length < 2) errors.name = "Атыңызды жазыңыз.";
    if (surname.length < 2) errors.surname = "Фамилияңызды жазыңыз.";
    if (school.length < 2) errors.school = "Мектеп же аймакты жазыңыз.";
    if (!SUBJECTS.includes(subject)) errors.subject = "Предметти тандаңыз.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Почтаны туура жазыңыз.";
    if (password.length < 8) errors.password = "Сырсөз кеминде 8 белгиден турсун.";
    if (password !== confirm) errors.confirm = "Сырсөздөр дал келбейт.";
    return { errors, name, surname, school, subject, email, password };
  }

  const localProvider = {
    async register(input) {
      const checked = validateRegistration(input || {});
      if (Object.keys(checked.errors).length) return { ok: false, errors: checked.errors };
      const users = readUsers();
      if (users.some((user) => user.email === checked.email)) {
        return { ok: false, errors: { email: "Бул почта менен мугалим катталган." } };
      }
      const salt = randomHex(16);
      const record = {
        id: randomHex(16),
        name: checked.name,
        surname: checked.surname,
        school: checked.school,
        subject: checked.subject,
        email: checked.email,
        salt,
        hash: await sha256(`${salt}:${checked.password}`),
      };
      users.push(record);
      writeUsers(users);
      storage().setItem(SESSION_KEY, record.id);
      const user = publicUser(record);
      emit();
      return { ok: true, user };
    },
    async login(email, password) {
      const normalized = normalizeEmail(email);
      const secret = String(password || "");
      const record = readUsers().find((user) => user.email === normalized);
      const hash = record ? await sha256(`${record.salt}:${secret}`) : "";
      if (!record || hash !== record.hash) {
        return { ok: false, errors: { form: "Почта же сырсөз туура эмес." } };
      }
      storage().setItem(SESSION_KEY, record.id);
      const user = publicUser(record);
      emit();
      return { ok: true, user };
    },
    async logout() {
      storage().removeItem(SESSION_KEY);
      emit();
      return { ok: true };
    },
    currentUser() {
      const id = storage().getItem(SESSION_KEY);
      return publicUser(readUsers().find((user) => user.id === id));
    },
  };

  function missingProvider(label) {
    const fail = async () => ({
      ok: false,
      errors: { form: `${label} азырынча туташтырылган жок. js/auth-config.js файлын караңыз.` },
    });
    return {
      register: fail,
      login: async () => fail(),
      logout: async () => ({ ok: true }),
      currentUser: () => null,
    };
  }

  function activeProvider() {
    const name = root.AUTH_CONFIG && root.AUTH_CONFIG.provider;
    if (name === "firebase") return missingProvider("Firebase");
    if (name === "supabase") return missingProvider("Supabase");
    return localProvider;
  }

  const api = {
    SUBJECTS,
    register(input) {
      return activeProvider().register(input);
    },
    login(email, password) {
      return activeProvider().login(email, password);
    },
    logout() {
      return activeProvider().logout();
    },
    currentUser() {
      return activeProvider().currentUser();
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };

  root.TrainerAuth = api;
})(typeof window !== "undefined" ? window : globalThis);
