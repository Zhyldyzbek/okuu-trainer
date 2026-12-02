"use strict";

(function () {
  const lib = window.TrainerLib;
  const course = window.COURSE;
  const app = document.querySelector("#app");
  const nav = document.querySelector("#nav");
  const menuButton = document.querySelector("#menu-toggle");
  const themeButton = document.querySelector("#theme-toggle");
  const letters = ["А", "Б", "В", "Г", "Д", "Е"];
  const quizRuns = new Map();
  const auth = window.TrainerAuth;
  const PROGRESS_KEY = "taryh-progress-v1";
  let state = lib.loadState();
  let guestProgress = { opened: Object.create(null), quizzes: Object.create(null) };
  let quizObserver = null;

  function readProgressBook() {
    try {
      const value = JSON.parse(localStorage.getItem(PROGRESS_KEY) || "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch {
      return {};
    }
  }

  function progressFor(userId) {
    const normalized = lib.normalizeState((readProgressBook()[userId]) || {});
    return { opened: normalized.opened, quizzes: normalized.quizzes };
  }

  function mergeProgress(base, extra) {
    const opened = Object.assign(Object.create(null), base.opened, extra.opened);
    const quizzes = Object.assign(Object.create(null), base.quizzes);
    Object.keys(extra.quizzes || {}).forEach((key) => {
      const incoming = extra.quizzes[key];
      const current = quizzes[key];
      if (!current || incoming.best > current.best) quizzes[key] = incoming;
    });
    return { opened, quizzes };
  }

  function applySession() {
    const theme = state.theme;
    const user = auth.currentUser();
    const next = lib.emptyState();
    next.theme = theme;
    if (user) {
      const merged = mergeProgress(progressFor(user.id), guestProgress);
      next.opened = merged.opened;
      next.quizzes = merged.quizzes;
      next.name = `${user.name} ${user.surname}`.trim();
      guestProgress = { opened: Object.create(null), quizzes: Object.create(null) };
    }
    state = next;
  }

  function persist() {
    try {
      localStorage.setItem(lib.STORAGE_KEY, JSON.stringify({ theme: state.theme || "" }));
    } catch {
      return false;
    }
    const user = auth.currentUser();
    if (!user) return true;
    try {
      const book = readProgressBook();
      book[user.id] = { opened: state.opened, quizzes: state.quizzes };
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(book));
      return true;
    } catch {
      return false;
    }
  }

  state.opened = Object.create(null);
  state.quizzes = Object.create(null);
  state.name = "";
  applySession();

  if (!lib || !course) {
    app.innerHTML = '<p class="banner" role="alert">Курстун файлы жүктөлгөн жок. js/lib.js жана data/course.js файлдарын текшериңиз.</p>';
    return;
  }

  const esc = lib.escapeHtml;

  function currentTheme() {
    if (document.documentElement.dataset.theme === "dark" || document.documentElement.dataset.theme === "light") {
      return document.documentElement.dataset.theme;
    }
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function applyTheme() {
    if (state.theme === "dark" || state.theme === "light") document.documentElement.dataset.theme = state.theme;
    const theme = currentTheme();
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme === "dark" ? "#121926" : "#f0f2f7";
    const dark = theme === "dark";
    themeButton.innerHTML = dark
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14.5 3.2a8.2 8.2 0 1 0 6.3 12.8 7 7 0 0 1-6.3-12.8z"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M12 3.2v2.2M12 18.6v2.2M3.2 12h2.2M18.6 12h2.2M5.8 5.8l1.6 1.6M16.6 16.6l1.6 1.6M18.2 5.8l-1.6 1.6M7.4 16.6l-1.6 1.6"/></svg>';
    themeButton.setAttribute("aria-label", dark ? "Күндүзгү режимге өтүү" : "Түнкү режимге өтүү");
    themeButton.setAttribute("aria-pressed", dark ? "true" : "false");
  }

  function reducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function route() {
    let raw = decodeURIComponent((location.hash || "#/").replace(/^#/, ""));
    if (!raw.startsWith("/")) raw = `/${raw}`;
    const parts = raw.split("/").filter(Boolean);
    const name = parts[0] || "bashy";
    if (name === "modul") return { name, module: (course.modules || []).find((item) => item.id === parts[1]) || null };
    if (name === "lektsiya") return { name, found: lib.findLecture(course, parts[1], parts[2]) };
    if (["bashy", "kurstar", "moduldar", "jiyintyk", "metodika", "avtor", "baylanysh", "kiruu", "kattaluu", "kabinet"].includes(name)) return { name };
    return { name: "missing" };
  }

  function navKey(name) {
    if (name === "modul" || name === "lektsiya") return "moduldar";
    return name;
  }

  function paintAccount() {
    const slot = document.querySelector("#account-slot");
    if (!slot) return;
    const user = auth.currentUser();
    if (!user) {
      slot.innerHTML = `<a class="auth-link auth-link-ghost" href="#/kiruu">Кирүү</a><a class="auth-link auth-link-solid" href="#/kattaluu">Катталуу</a>`;
      return;
    }
    const label = `${user.name} ${user.surname}`.trim();
    slot.innerHTML = `<div class="account-menu"><button type="button" class="auth-link auth-link-ghost" id="account-toggle" aria-expanded="false" aria-controls="account-panel">${esc(label)}</button><div id="account-panel" class="account-panel" hidden><a href="#/kabinet">Менин кабинетим</a><button type="button" data-logout>Чыгуу</button></div></div>`;
  }

  function syncChrome(summary, name) {
    paintAccount();
    const current = navKey(name);
    document.querySelectorAll("[data-nav]").forEach((link) => {
      if (link.dataset.nav === current) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  function closeMenu(returnFocus) {
    document.body.classList.remove("nav-open");
    menuButton.setAttribute("aria-expanded", "false");
    if (returnFocus) menuButton.focus();
  }

  function icon(name) {
    const paths = {
      board: '<rect x="5" y="6" width="22" height="16" rx="2"/><path d="M12 26h8M9 11h14M9 15h10M9 19h8"/>',
      compass: '<circle cx="16" cy="16" r="10"/><path d="m16 8 2.4 6.4L16 24l-2.4-9.6L16 8z"/>',
      landmark: '<path d="M6 13h20M8 13v12M16 13v12M24 13v12M4 25h24M16 6l10 7H6l10-7z"/>',
      users: '<circle cx="11" cy="12" r="3"/><circle cx="21" cy="13" r="2.5"/><path d="M5.5 24c.6-3.1 2.8-4.6 5.5-4.6s4.9 1.5 5.5 4.6M18.2 20.4c1.5-.5 3.2-.3 4.8.7 1.1.7 1.9 1.8 2.2 3"/>',
    };
    return `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.board}</svg>`;
  }

  function statusChip(moduleId, lectureId) {
    const status = lib.statusFor(state, lib.lectureKey(moduleId, lectureId));
    return `<span class="status status-${status.id}">${esc(status.label)}</span>`;
  }

  function lectureHref(moduleId, lectureId) {
    return `#/lektsiya/${encodeURIComponent(moduleId)}/${encodeURIComponent(lectureId)}`;
  }

  function crumbs(items) {
    return `<nav class="crumbs" aria-label="Жол">${items.map((item, index) => {
      if (index === items.length - 1 || !item.href) return `<span aria-current="page">${esc(item.label)}</span>`;
      return `<a href="${esc(item.href)}">${esc(item.label)}</a>`;
    }).join('<span aria-hidden="true">/</span>')}</nav>`;
  }

  function downloadFile(filename, text) {
    const blob = new Blob([`\uFEFF${text}`], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = lib.safeFilename(filename);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const studentCourses = [
    {
      title: "Кыргызстан тарыхы",
      description: "Эне-Сай кыргыздары, Карахандар жана Теңир-Тоодогу көчмөн коом.",
      icon: "landmark",
      track: "kg",
      tone: "blue"
    },
    {
      title: "Дүйнө тарыхы",
      description: "Орто кылымдагы мамлекеттер, Кайра жаралуу жана географиялык ачылыштар.",
      icon: "compass",
      track: "world",
      tone: "amber"
    }
  ];

  function studentCards() {
    return studentCourses.map((item) => `<a class="path-card path-card--${item.tone}" href="https://zhyldyzbek.github.io/zhyldtaryh/#lectures/${item.track}">
      <span class="icon-tile">${icon(item.icon)}</span>
      <div class="path-copy"><h3>${esc(item.title)}</h3><p>${esc(item.description)}</p></div>
      <span class="path-meta">7-класс</span>
    </a>`).join("");
  }

  function teacherCard(summary) {
    return `<a class="path-card path-card--violet" href="#/moduldar">
      <span class="icon-tile">${icon("board")}</span>
      <div class="path-copy"><h3>Мугалимдер үчүн курс</h3><p>Сабакты пландоо, тарыхый булактар менен иштөө жана баалоо.</p></div>
      <span class="path-meta">${summary.lectureCount} лекция</span>
    </a>`;
  }

  function moduleCards(summary) {
    return course.modules.map((module, index) => {
      const stat = summary.modules[index];
      return `<a class="module-card" href="#/modul/${esc(module.id)}">
        <span class="icon-tile">${icon(module.icon)}</span>
        <h3>${esc(module.title)}</h3>
        <p class="module-meta">${stat.mastered}/${stat.total} өздөштүрүлдү</p>
      </a>`;
    }).join("");
  }

  function glyph(cls, name) {
    const figures = {
      ibex: '<path d="M118 78c-22-6-48-4-70 8"/><path d="M52 84l-4 28M70 82l-2 30M96 80l4 28M114 78l8 24"/><path d="M112 76c10-14 16-26 14-36"/><path d="M124 42c8-2 16 2 14 8"/><path d="M122 46C132 18 96 8 86 28c-6 12 8 22 22 12 8-6 4-18-6-16"/>',
      sun: '<circle cx="70" cy="70" r="16"/><path d="M70 28v18M70 96v18M28 70h18M94 70h18M40 40l12 12M88 88l12 12M100 40L88 52M52 88L40 100"/>',
      archer: '<circle cx="58" cy="28" r="7"/><path d="M58 36v34M58 70l-16 28M58 70l18 26M58 48l22 6"/><path d="M78 42c16 8 20 28 8 42"/><path d="M46 46l34 8"/>',
      deer: '<path d="M36 86c22-10 52-8 78 4"/><path d="M48 88l-2 26M66 86l2 28M90 86l4 26M110 88l8 22"/><path d="M108 84c8-16 10-28 6-36"/><path d="M112 50c6-4 14 0 12 8"/><path d="M110 52c-2-22 10-34 8-46M104 28l10-16M118 24l14-12M114 48c8-20 22-28 28-40M124 22l12-8"/>',
      mountains: '<path d="M8 108L36 42l18 34L78 18l28 58 26-34 22 66"/>',
      spiral: '<path d="M96 78c0-28-40-32-44-4-4 26 36 34 48 8 10-22-8-40-28-36"/>',
      mandog: '<circle cx="48" cy="24" r="7"/><path d="M48 32v36M48 42l-16 18M48 44l18 14M48 68l-12 28M48 68l14 26"/><path d="M78 78c16-4 28-2 34 6M84 82l-2 20M96 84l2 20M110 82l6 16M112 78c8-8 16-6 18-2"/>',
      diamond: '<path d="M70 12l48 48-48 48-48-48z"/><path d="M70 32l28 28-28 28-28-28z"/><path d="M70 8v8M70 104v8M18 60h8M114 60h8"/>',
    };
    return `<svg class="glyph ${cls}" viewBox="0 0 160 140" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round">${figures[name]}</svg>`;
  }

  function gateArt() {
    const placed = [
      ["g-ibex-top", "ibex"],
      ["g-sun", "sun"],
      ["g-archer", "archer"],
      ["g-deer-top", "deer"],
      ["g-mountains", "mountains"],
      ["g-spiral", "spiral"],
      ["g-ibex-bottom", "ibex"],
      ["g-man-dog", "mandog"],
      ["g-diamond", "diamond"],
      ["g-deer-bottom", "deer"],
    ];
    return `<div class="gate-art" aria-hidden="true">${placed.map(([cls, name]) => glyph(cls, name)).join("")}</div>`;
  }

  function viewGate(tab) {
    const user = auth.currentUser();
    const loginOn = tab !== "register";
    const options = auth.SUBJECTS.map((item) => `<option value="${esc(item)}">${esc(item)}</option>`).join("");
    const card = user
      ? `<div class="gate-card"><h2>Кабинет ачык</h2><p>${esc(user.name)} ${esc(user.surname)}, материалдар сизге ачык.</p><a class="button button-primary gate-submit" href="#/moduldar">Модулдарга өтүү</a><button type="button" class="button button-ghost" data-logout>Чыгуу</button></div>`
      : `<div class="gate-card">
          <div class="gate-tabs" role="tablist" aria-label="Кирүү же катталуу">
            <a role="tab" aria-selected="${loginOn ? "true" : "false"}" href="#/kiruu">Кирүү</a>
            <a role="tab" aria-selected="${loginOn ? "false" : "true"}" href="#/kattaluu">Катталуу</a>
          </div>
          ${loginOn ? `<form class="gate-form" data-auth-form="login" novalidate>
            <h2>Жеке кабинетке кирүү</h2>
            <p>Катталган электрондук почтаңыз жана сыр сөзүңүз менен кириңиз.</p>
            <p class="field-error" data-error-for="form" role="alert"></p>
            <label for="login-email">Электрондук почта</label>
            <input id="login-email" name="email" type="email" autocomplete="email" placeholder="mugalim@mektep.kg">
            <div class="label-row"><label for="login-password">Сыр сөз</label><button type="button" class="text-button" data-forgot>Сыр сөздү унуттуңузбу?</button></div>
            <div class="secret">
              <input id="login-password" name="password" type="password" autocomplete="current-password">
              <button type="button" class="eye" data-toggle-password="login-password" data-eye aria-pressed="false" aria-label="Сыр сөздү көрсөтүү"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" d="M2.5 12S6.2 6.5 12 6.5 21.5 12 21.5 12 17.8 17.5 12 17.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></button>
            </div>
            <p id="forgot-note" class="hint" hidden>Сырсөз ушул браузерде гана сакталат жана почтага жөнөтүлбөйт. Унутулса, жаңы почта менен катталыңыз.</p>
            <button class="button button-primary gate-submit" type="submit">Кирүү жана баштоо <span aria-hidden="true">→</span></button>
          </form>` : `<form class="gate-form" data-auth-form="register" novalidate>
            <h2>Кабинет ачуу</h2>
            <p>Катталгандан кийин лекциялар жана тесттер сиздин атыңыздан сакталат.</p>
            <p class="field-error" data-error-for="form" role="alert"></p>
            <label for="reg-name">Аты</label>
            <input id="reg-name" name="name" autocomplete="given-name">
            <p class="field-error" data-error-for="name" role="alert"></p>
            <label for="reg-surname">Фамилиясы</label>
            <input id="reg-surname" name="surname" autocomplete="family-name">
            <p class="field-error" data-error-for="surname" role="alert"></p>
            <label for="reg-school">Мектеп же аймак</label>
            <input id="reg-school" name="school" autocomplete="organization">
            <p class="field-error" data-error-for="school" role="alert"></p>
            <label for="reg-subject">Предмет</label>
            <select id="reg-subject" name="subject"><option value="">Тандаңыз</option>${options}</select>
            <p class="field-error" data-error-for="subject" role="alert"></p>
            <label for="reg-email">Электрондук почта</label>
            <input id="reg-email" name="email" type="email" autocomplete="email" placeholder="mugalim@mektep.kg">
            <p class="field-error" data-error-for="email" role="alert"></p>
            <label for="reg-password">Сыр сөз</label>
            <div class="secret"><input id="reg-password" name="password" type="password" autocomplete="new-password"><button type="button" class="eye" data-toggle-password="reg-password" data-eye aria-pressed="false" aria-label="Сыр сөздү көрсөтүү"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" d="M2.5 12S6.2 6.5 12 6.5 21.5 12 21.5 12 17.8 17.5 12 17.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></button></div>
            <p class="field-error" data-error-for="password" role="alert"></p>
            <label for="reg-confirm">Сыр сөздү кайталаңыз</label>
            <input id="reg-confirm" name="confirm" type="password" autocomplete="new-password">
            <p class="field-error" data-error-for="confirm" role="alert"></p>
            <button class="button button-primary gate-submit" type="submit">Катталуу жана баштоо <span aria-hidden="true">→</span></button>
          </form>`}
        </div>`;
    return `<section class="gate">${gateArt()}<div class="wrap gate-grid">
      <div class="gate-copy">
        <p class="eyebrow">Мугалимдер үчүн</p>
        <p class="bitik" aria-hidden="true">𐰉𐰃𐱅𐰃𐰚𐰇𐰲</p>
        <h1 id="portal-title">Тарыхты окутуунун теориясы жана методикасына кош келдиңиз</h1>
        <p>Бардык окуу материалдары катталгандан кийин ачылат.</p>
      </div>
      ${card}
    </div></section>`;
  }

  function viewHome() {
    return viewGate("login");
  }

  function viewCatalog(summary) {
    return `<section class="page-intro"><div class="wrap">
      <h1>Тарых курстары</h1>
      <p class="lead">7-класстын окуучулары жана мектеп мугалимдери үчүн.</p>
    </div></section>
    <div class="wrap section catalog-board">
      <section aria-labelledby="students-title">
        <div class="section-head"><h2 id="students-title">Окуучуларга</h2></div>
        <p class="catalog-note">Лекциялар, практикалык иштер жана тесттер кыргызча жана орусча жеткиликтүү.</p>
        <div class="path-grid">${studentCards()}</div>
      </section>
      <section aria-labelledby="teachers-title">
        <div class="section-head"><h2 id="teachers-title">Мугалимдерге</h2><a class="text-link" href="#/metodika">Методика</a></div>
        <p class="catalog-note">${summary.lectureCount} лекция, жүктөлүүчү материалдар жана өзүн-өзү текшерүү.</p>
        <div class="module-grid">${moduleCards(summary)}</div>
      </section>
    </div>`;
  }


  function viewModules(summary) {
    const blocks = course.modules.map((module, index) => {
      const stat = summary.modules[index];
      const lectures = module.lectures.map((lecture) => `<a class="t-card" href="${lectureHref(module.id, lecture.id)}">
        <span class="module-top">${statusChip(module.id, lecture.id)}<span class="meta">${lecture.minutes} мүнөт</span></span>
        <h3>${esc(lecture.title)}</h3>
        <p class="clamp">${esc(lecture.summary)}</p>
      </a>`).join("");
      return `<section class="section" id="${esc(module.id)}">
        <div class="section-head">
          <div><p class="eyebrow">Модуль ${String(index + 1).padStart(2, "0")}</p><h2>${esc(module.title)}</h2></div>
          <p>${stat.mastered}/${stat.total}</p>
        </div>
        <p class="lead">${esc(module.outcome)}</p>
        <div class="timeline">${lectures}</div>
      </section>`;
    }).join("");
    return `<section class="page-intro"><div class="wrap">
      <p class="eyebrow">Курс</p>
      <h1>Модулдар</h1>
      <p class="lead">Ар бир лекцияда максат, сабакта колдонуу, материал жана кыска тест бар.</p>
    </div></section><div class="wrap">${blocks}</div>`;
  }

  function viewModule(item, summary) {
    if (!item.module) return viewMissing();
    const module = item.module;
    const stat = summary.modules.find((entry) => entry.id === module.id);
    const lectures = module.lectures.map((lecture, index) => `<a class="t-card" href="${lectureHref(module.id, lecture.id)}">
      <span class="module-top"><span class="module-no">${String(index + 1).padStart(2, "0")}</span>${statusChip(module.id, lecture.id)}</span>
      <h3>${esc(lecture.title)}</h3>
      <p>${esc(lecture.summary)}</p>
      <p class="meta">${lecture.minutes} мүнөт · ${lecture.quiz.length} суроо</p>
    </a>`).join("");
    return `<section class="page-intro"><div class="wrap">
      ${crumbs([{ label: "Модулдар", href: "#/moduldar" }, { label: module.title }])}
      <p class="eyebrow">${stat.mastered}/${stat.total} өздөштүрүлдү</p>
      <h1>${esc(module.title)}</h1>
      <p class="lead">${esc(module.outcome)}</p>
    </div></section><div class="wrap section"><div class="timeline">${lectures}</div></div>`;
  }

  function materialsBlock(module, lecture) {
    const extras = (lecture.materials || []).map((item, index) => {
      if (item.type === "link") {
        const href = lib.safeUrl(item.href);
        if (!href) return "";
        return `<a class="link-card" href="${esc(href)}" target="_blank" rel="noopener noreferrer"><span><strong>${esc(item.title)}</strong><p>${esc(item.note || "Жаңы бетте ачылат")}</p></span><span aria-hidden="true">↗</span></a>`;
      }
      return `<div class="material"><span><strong>${esc(item.title)}</strong><p>Тексттик баракча</p></span><button type="button" class="button button-ghost" data-download="material" data-material="${index}">Жүктөө</button></div>`;
    }).join("");
    return `<section id="materials"><h2>Материалдар</h2><div class="material-list">
      <div class="material"><span><strong>Сабак баракчасы</strong><p>Максат, негизги ой жана сабакта колдонуу</p></span><button type="button" class="button button-ghost" data-download="handout">Жүктөө</button></div>
      <div class="material"><span><strong>Тесттин ачкычы</strong><p>Мугалим үчүн. Жоопторду алдын ала бербеңиз.</p></span><button type="button" class="button button-ghost" data-download="key">Жүктөө</button></div>
      ${extras}
    </div></section>`;
  }

  function quizBlock(lecture, key) {
    const run = quizRuns.get(key) || { index: 0, phase: "ask", answers: [] };
    const saved = state.quizzes[key];
    const total = lecture.quiz.length;
    const mark = lib.passingMark(total);
    const savedLine = saved ? `<p class="saved-score">Мыкты жыйынтык: ${saved.best}/${saved.total}${lib.isPassing(saved.best, saved.total) ? " · өздөштүрүлдү" : ""}</p>` : "";
    if (run.phase === "done") {
      const passed = lib.isPassing(run.score, total);
      return `<section class="quiz" id="quiz" data-quiz="${esc(key)}"><h2>Өзүн-өзү текшерүү</h2>${savedLine}
        <div class="quiz-score" tabindex="-1"><p class="quiz-score-num">${run.score}/${total}</p><p>${passed ? "Бул лекция өздөштүрүлдү." : `Кеминде ${mark} туура жооп керек. Дагы бир жолу аракет кылыңыз.`}</p></div>
        <button type="button" class="button button-primary" data-retry="${esc(key)}">Кайра аракет кылуу</button>
      </section>`;
    }
    const question = lecture.quiz[run.index];
    const locked = run.phase === "feedback";
    const chosen = run.answers[run.index];
    const choices = question.choices.map((choice, index) => {
      const classes = ["choice"];
      if (locked && index === question.answer) classes.push("is-key");
      if (locked && chosen === index && index !== question.answer) classes.push("is-miss");
      return `<label class="${classes.join(" ")}"><input type="radio" name="quiz-${run.index}" value="${index}" ${locked ? "disabled" : ""} ${locked && chosen === index ? "checked" : ""}><span><b>${letters[index] || index + 1}</b> ${esc(choice)}</span></label>`;
    }).join("");
    const doneCount = run.index + (locked ? 1 : 0);
    const feedback = locked
      ? `<p class="q-feedback" tabindex="-1">${esc(question.feedback)}</p><button type="button" class="button button-primary" data-quiz-next="${esc(key)}">${run.index + 1 === total ? "Жыйынтыкты көрүү" : "Кийинки суроо"}</button>`
      : `<p class="hint">Жоопту тандасаңыз, түшүндүрмө дароо чыгат. Өздөштүрүү үчүн кеминде ${mark} туура жооп керек.</p>`;
    return `<section class="quiz" id="quiz" data-quiz="${esc(key)}">
      <div class="section-head"><h2>Өзүн-өзү текшерүү</h2><p>${run.index + 1} / ${total}</p></div>
      ${savedLine}
      <div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${doneCount}" aria-label="Тесттин кадамы"><span style="width:${Math.round((doneCount / total) * 100)}%"></span></div>
      <fieldset><legend class="quiz-legend" tabindex="-1">${esc(question.prompt)}</legend><div class="choices">${choices}</div></fieldset>
      ${feedback}
    </section>`;
  }

  function viewLecture(item) {
    if (!item.found) return viewMissing();
    const { module, lecture } = item.found;
    const key = lib.lectureKey(module.id, lecture.id);
    if (!state.opened[key]) {
      state.opened[key] = Date.now();
      state.unsaved = auth.currentUser() ? !persist() : false;
    }
    const near = lib.neighbors(course, module.id, lecture.id);
    const goals = lecture.goals.map((goal) => `<li><span class="tick" aria-hidden="true">✓</span><span>${esc(goal)}</span></li>`).join("");
    const sections = lecture.sections.map((section) => `<section><h2>${esc(section.title)}</h2><div class="prose">${section.paragraphs.map((paragraph) => `<p>${esc(paragraph)}</p>`).join("")}</div></section>`).join("");
    const pager = `<nav class="pager" aria-label="Лекциялар">
      ${near.prev ? `<a class="button button-ghost" href="${lectureHref(near.prev.module.id, near.prev.lecture.id)}">Мурунку</a>` : ""}
      ${near.next ? `<a class="button button-primary" href="${lectureHref(near.next.module.id, near.next.lecture.id)}">Кийинки лекция</a>` : `<a class="button button-primary" href="#/jiyintyk">Жыйынтык</a>`}
    </nav>`;
    return `<header class="lecture-hero"><div class="wrap">
      ${crumbs([{ label: "Модулдар", href: "#/moduldar" }, { label: module.title, href: `#/modul/${module.id}` }, { label: lecture.title }])}
      <p class="eyebrow">${esc(module.title)}</p>
      <h1>${esc(lecture.title)}</h1>
      <p class="lead">${esc(lecture.summary)}</p>
      <div class="chips">${statusChip(module.id, lecture.id)}<span class="chip">${lecture.minutes} мүнөт</span><span class="chip">${lecture.quiz.length} суроо</span></div>
    </div></header>
    <div class="sheet"><div class="wrap lecture-grid" data-lecture-key="${esc(key)}">
      <div class="prose">
        ${auth.currentUser()
          ? (state.unsaved ? '<p class="banner" role="alert">Жыйынтык сакталган жок. Кайра аракет кылыңыз.</p>' : "")
          : '<p class="notice">Лекцияны азыр окуса болот. Жыйынтык сакталышы үчүн <a href="#/kattaluu">катталыңыз</a>.</p>'}
        <section id="goals"><h2>Сабактын максаттары</h2><ul class="goals">${goals}</ul></section>
        ${sections}
        <aside class="callout" id="classroom"><p class="eyebrow">Сабакта колдонуу</p><p>${esc(lecture.classroom)}</p></aside>
        ${materialsBlock(module, lecture)}
        ${quizBlock(lecture, key)}
        ${pager}
      </div>
      <aside class="lecture-side"><div class="side-card">
        <p class="eyebrow">Ушул лекцияда</p>
        <div class="jump-list">
          <button type="button" data-jump="goals">Максаттар</button>
          <button type="button" data-jump="classroom">Сабакта колдонуу</button>
          <button type="button" data-jump="materials">Материалдар</button>
          <button type="button" data-jump="quiz">Тест</button>
        </div>
        <button type="button" class="button button-ghost" data-print>Басып чыгаруу</button>
      </div></aside>
    </div>
    <button type="button" class="quiz-jump button button-primary" data-jump="quiz">Тестке өтүү</button>
    </div>`;
  }

  function viewResults(summary) {
    const rows = lib.flatLectures(course).map((item) => {
      const key = lib.lectureKey(item.module.id, item.lecture.id);
      const quiz = state.quizzes[key];
      const score = quiz ? `${quiz.best}/${quiz.total}` : "—";
      return `<a class="result-item t-card" href="${lectureHref(item.module.id, item.lecture.id)}">
        <span class="module-top">${statusChip(item.module.id, item.lecture.id)}<span class="meta">${esc(score)}</span></span>
        <h3>${esc(item.lecture.title)}</h3>
        <p class="meta">${esc(item.module.title)}</p>
      </a>`;
    }).join("");
    const bars = summary.modules.map((module) => {
      const width = module.total ? Math.round((module.mastered / module.total) * 100) : 0;
      return `<div><div class="section-head"><h3>${esc(module.title)}</h3><p>${module.mastered}/${module.total}</p></div><div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="${module.total}" aria-valuenow="${module.mastered}" aria-label="${esc(module.title)}"><span style="width:${width}%"></span></div></div>`;
    }).join("");
    const user = auth.currentUser();
    const intro = user
      ? `${esc(user.name)} ${esc(user.surname)}. Жыйынтык ушул браузердеги кабинетиңизде сакталат.`
      : "Катталган мугалимдин жыйынтыгы гана сакталат.";
    return `<section class="page-intro"><div class="wrap">
      <p class="eyebrow">${user ? esc(user.school) : "Каттоо"}</p>
      <h1>Окуу жыйынтыктары</h1>
      <p class="lead">${intro}</p>
      ${user ? "" : '<p class="notice">Жыйынтыкты сактоо үчүн <a href="#/kattaluu">катталыңыз</a> же <a href="#/kiruu">кириңиз</a>.</p>'}
    </div></section>
    <div class="wrap section split">
      <div class="surface" style="padding:1.1rem">
        <div class="stat-row">
          <div class="stat"><b>${summary.percent}%</b><span>өздөштүрүү</span></div>
          <div class="stat"><b>${summary.mastered}</b><span>бүткөн лекция</span></div>
          <div class="stat"><b>${summary.opened}</b><span>ачылган</span></div>
        </div>
      </div>
      <div class="surface" style="padding:1.1rem;display:grid;gap:1rem">${bars}</div>
    </div>
    <div class="wrap section"><div class="result-list">${rows}</div></div>
    <div class="wrap section danger">
      <button type="button" class="button button-ghost" data-reset-ask>Жыйынтыкты өчүрүү</button>
      <div id="reset-panel" class="surface" style="padding:1rem" hidden>
        <p>Өчүрүү лекцияларды жок кылбайт. Ушул браузердеги белгилер гана тазаланат.</p>
        <div class="inline-actions" style="margin-top:0.8rem">
          <button type="button" class="button button-primary" data-reset-yes>Ооба, өчүрүү</button>
          <button type="button" class="button button-ghost" data-reset-no>Жок</button>
        </div>
      </div>
    </div>`;
  }

  function viewMethod() {
    const cards = course.resources.map((resource) => {
      const points = (resource.points || []).map((point) => `<li>${esc(point)}</li>`).join("");
      const links = (resource.links || []).map((link) => {
        const href = lib.safeUrl(link.href);
        return href ? `<a class="link-card" href="${esc(href)}" target="_blank" rel="noopener noreferrer"><span><strong>${esc(link.title)}</strong><p>Жаңы бетте ачылат</p></span><span aria-hidden="true">↗</span></a>` : "";
      }).join("");
      const download = resource.download ? `<button type="button" class="button button-primary" data-download="resource" data-resource="${esc(resource.id)}">${esc(resource.download.title || "Жүктөө")}</button>` : "";
      return `<article class="resource" style="padding:1.1rem;display:grid;gap:0.7rem">
        <h3>${esc(resource.title)}</h3>
        <p>${esc(resource.summary)}</p>
        ${points ? `<ul class="plain">${points}</ul>` : ""}
        ${links}
        ${download}
      </article>`;
    }).join("");
    return `<section class="page-intro"><div class="wrap">
      <p class="eyebrow">Методика</p>
      <h1>Тарыхты окутуунун материалдары</h1>
      <p class="lead">Сабак планы, булак барагы, суроо тепкичи жана кыска семинар. Баракчаларды жүктөп, өз сабагыңызга ылайыктап толтуруңуз.</p>
    </div></section><div class="wrap section"><div class="resource-grid">${cards}</div></div>`;
  }

  function viewAbout() {
    const bio = course.author.bio.map((paragraph) => `<p>${esc(paragraph)}</p>`).join("");
    const href = lib.safeUrl(course.author.studentCourse.href);
    return `<section class="page-intro"><div class="wrap split">
      <div>
        <p class="eyebrow">Автор</p>
        <h1>${esc(course.author.name)}</h1>
        <p class="lead">${esc(course.author.role)}</p>
        <div class="prose" style="margin-top:1rem">${bio}</div>
      </div>
      <aside class="side-card">
        <p class="eyebrow">Окуучулар үчүн</p>
        <h2>${esc(course.author.studentCourse.label)}</h2>
        <p>Теманын өзү ошол курста. Бул сайт мугалимге ошол теманы сабакта кантип өтүүнү көрсөтөт.</p>
        ${href ? `<a class="button button-primary" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Курсту ачуу</a>` : ""}
        <a class="button button-ghost" href="#/baylanysh">Байланыш</a>
      </aside>
    </div></section>`;
  }

  function viewContact() {
    const links = (course.contacts.links || []).map((link) => {
      const href = lib.safeUrl(link.href);
      if (!href) return "";
      return `<a class="link-card" href="${esc(href)}" target="_blank" rel="noopener noreferrer"><span><strong>${esc(link.label)}</strong><p>${esc(link.note || "")}</p></span><span aria-hidden="true">↗</span></a>`;
    }).join("");
    const email = typeof course.contacts.email === "string" && course.contacts.email.includes("@")
      ? `<a class="button button-primary" href="mailto:${esc(course.contacts.email)}">${esc(course.contacts.email)}</a>` : "";
    const phone = typeof course.contacts.phone === "string" && course.contacts.phone.trim()
      ? `<a class="button button-ghost" href="tel:${esc(course.contacts.phone.replace(/\s/g, ""))}">${esc(course.contacts.phone)}</a>` : "";
    return `<section class="page-intro"><div class="wrap">
      <p class="eyebrow">Байланыш</p>
      <h1>Суроо жана семинар</h1>
      <p class="lead">${esc(course.contacts.intro)}</p>
      <div class="inline-actions" style="margin-top:1rem">${email}${phone}</div>
      <div class="link-list" style="margin-top:1rem">${links}</div>
    </div></section>`;
  }

  function textField(id, label, name, type, autocomplete) {
    const control = type === "password"
      ? `<div class="password-row"><input id="${id}" name="${name}" type="password" autocomplete="${autocomplete}"><button type="button" class="button button-ghost" data-toggle-password="${id}" aria-pressed="false">Көрсөтүү</button></div>`
      : `<input id="${id}" name="${name}" type="${type}" autocomplete="${autocomplete}">`;
    return `<div class="field"><label for="${id}">${label}</label>${control}<p class="field-error" data-error-for="${name}" role="alert"></p></div>`;
  }

  function viewRegister() {
    return viewGate("register");
  }

  function viewLogin() {
    return viewGate("login");
  }

  function viewCabinet(summary) {
    const user = auth.currentUser();
    if (!user) {
      return `<section class="page-intro"><div class="wrap"><h1>Менин кабинетим</h1><p class="lead">Кабинет катталган мугалимге ачылат.</p><div class="hero-actions"><a class="button button-primary" href="#/kattaluu">Катталуу</a><a class="button button-ghost" href="#/kiruu">Кирүү</a></div></div></section>`;
    }
    const next = summary.next;
    const href = next ? lectureHref(next.module.id, next.lecture.id) : "#/jiyintyk";
    const label = next ? "Лекцияны улантуу" : "Жыйынтыкты көрүү";
    return `<section class="page-intro"><div class="wrap cabinet">
      <p class="eyebrow">Менин кабинетим</p>
      <h1>${esc(user.name)} ${esc(user.surname)}</h1>
      <p class="lead">${esc(user.school)} · ${esc(user.subject)}</p>
      <p class="hint">${esc(user.email)}</p>
      <div class="stat-row">
        <div class="stat"><b>${summary.percent}%</b><span>өздөштүрүү</span></div>
        <div class="stat"><b>${summary.mastered}</b><span>бүткөн лекция</span></div>
        <div class="stat"><b>${summary.lectureCount}</b><span>бардыгы</span></div>
      </div>
      <div class="hero-actions"><a class="button button-primary" href="${href}">${label}</a><a class="button button-ghost" href="#/jiyintyk">Толук жыйынтык</a></div>
    </div></section>`;
  }

  function viewMissing() {
    return `<section class="page-intro"><div class="wrap"><h1>Барак табылган жок</h1><p class="lead">Бул дарек курста жок. Модулдардан улантыңыз.</p><p style="margin-top:1rem"><a class="button button-primary" href="#/moduldar">Модулдарга өтүү</a></p></div></section>`;
  }

  function viewErrors(errors) {
    return `<section class="page-intro"><div class="wrap"><h1>Мазмунда ката</h1><p class="lead">data/course.js файлын оңдоп, баракты жаңылаңыз.</p><ul class="error-list">${errors.map((error) => `<li class="banner" role="alert">${esc(error)}</li>`).join("")}</ul></div></section>`;
  }

  function render(options = {}) {
    const y = options.keepScroll ? window.scrollY : 0;
    closeMenu(false);
    const currentEarly = route();
    document.body.classList.toggle("page-home", ["bashy", "kiruu", "kattaluu"].includes(currentEarly.name));
    const errors = lib.validateCourse(course);
    const summary = errors.length ? { mastered: 0, lectureCount: 0, modules: [] } : lib.summarize(course, state);
    const current = errors.length ? { name: "errors" } : route();
    let html = "";
    let title = course.title;
    if (errors.length) {
      html = viewErrors(errors);
      title = "Мазмунда ката";
    } else if (current.name === "bashy") html = viewHome(summary);
    else if (current.name === "kurstar") {
      html = viewCatalog(summary);
      title = "Курстар";
    } else if (current.name === "moduldar") {
      html = viewModules(summary);
      title = "Модулдар";
    } else if (current.name === "modul") {
      html = viewModule(current, summary);
      title = current.module ? current.module.title : "Модуль";
    } else if (current.name === "lektsiya") {
      html = viewLecture(current);
      title = current.found ? current.found.lecture.title : "Лекция";
    } else if (current.name === "jiyintyk") {
      html = viewResults(summary);
      title = "Окуу жыйынтыктары";
    } else if (current.name === "metodika") {
      html = viewMethod();
      title = "Методика";
    } else if (current.name === "avtor") {
      html = viewAbout();
      title = "Автор";
    } else if (current.name === "baylanysh") {
      html = viewContact();
      title = "Байланыш";
    } else if (current.name === "kattaluu") {
      html = viewRegister();
      title = "Катталуу";
    } else if (current.name === "kiruu") {
      html = viewLogin();
      title = "Кирүү";
    } else if (current.name === "kabinet") {
      html = viewCabinet(summary);
      title = "Менин кабинетим";
    } else html = viewMissing();
    app.innerHTML = html;
    document.title = title === course.title ? course.title : `${title} · ${course.title}`;
    syncChrome(summary, current.name);
    if (options.keepScroll) window.scrollTo(0, y);
    else window.scrollTo(0, 0);
    if (options.focus) {
      const target = document.querySelector(options.focus);
      if (target) {
        if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
      }
    } else if (!options.keepScroll) {
      app.focus({ preventScroll: true });
    }
    if (quizObserver) quizObserver.disconnect();
    const quiz = document.getElementById("quiz");
    const jump = document.querySelector(".quiz-jump");
    if (quiz && jump && "IntersectionObserver" in window) {
      quizObserver = new IntersectionObserver(([entry]) => {
        jump.classList.toggle("is-hidden", entry.isIntersecting || entry.boundingClientRect.top < 0);
      }, { threshold: 0.2 });
      quizObserver.observe(quiz);
    }
  }

  document.querySelector(".skip")?.addEventListener("click", (event) => {
    event.preventDefault();
    app.focus({ preventScroll: true });
    app.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
  });

  window.matchMedia("(min-width: 980px)").addEventListener("change", (event) => {
    if (event.matches) closeMenu(false);
  });

  themeButton.addEventListener("click", () => {
    state.theme = currentTheme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = state.theme;
    state.unsaved = !persist();
    applyTheme();
  });

  menuButton.addEventListener("click", () => {
    const open = document.body.classList.toggle("nav-open");
    menuButton.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) nav.querySelector("a")?.focus();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && document.body.classList.contains("nav-open")) {
      closeMenu(true);
      return;
    }
    if (event.key !== "Tab" || !document.body.classList.contains("nav-open")) return;
    const items = [...nav.querySelectorAll("a")];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  document.addEventListener("click", (event) => {
    if (document.body.classList.contains("nav-open") && !event.target.closest("#nav") && !event.target.closest("#menu-toggle")) {
      closeMenu(false);
    }
    if (!event.target.closest(".account-menu")) {
      const panel = document.getElementById("account-panel");
      const toggle = document.getElementById("account-toggle");
      if (panel) panel.hidden = true;
      if (toggle) toggle.setAttribute("aria-expanded", "false");
    }
    const button = event.target.closest("button");
    if (!button) return;
    if (button.id === "account-toggle") {
      const panel = document.getElementById("account-panel");
      panel.hidden = !panel.hidden;
      button.setAttribute("aria-expanded", panel.hidden ? "false" : "true");
      return;
    }
    if (button.dataset.logout !== undefined) {
      auth.logout().then(() => {
        guestProgress = { opened: Object.create(null), quizzes: Object.create(null) };
        applySession();
        if ((location.hash || "#/") !== "#/") location.hash = "#/";
        render();
      });
      return;
    }
    if (button.dataset.forgot !== undefined) {
      const note = document.getElementById("forgot-note");
      if (note) note.hidden = !note.hidden;
      return;
    }
    if (button.dataset.togglePassword) {
      const input = document.getElementById(button.dataset.togglePassword);
      const shown = input.type === "text";
      input.type = shown ? "password" : "text";
      button.setAttribute("aria-pressed", shown ? "false" : "true");
      if (button.dataset.eye !== undefined) {
        button.setAttribute("aria-label", shown ? "Сыр сөздү көрсөтүү" : "Сыр сөздү жашыруу");
      } else {
        button.textContent = shown ? "Көрсөтүү" : "Жашыруу";
      }
      return;
    }
    if (button.dataset.jump) {
      document.getElementById(button.dataset.jump)?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
      return;
    }
    if (button.dataset.print !== undefined) {
      window.print();
      return;
    }
    const article = button.closest("[data-lecture-key]");
    const found = article ? lib.findByKey(course, article.dataset.lectureKey) : null;
    if (button.dataset.download === "handout" && found) {
      downloadFile(`${found.lecture.id}.txt`, lib.handoutText(found.module, found.lecture));
      return;
    }
    if (button.dataset.download === "key" && found) {
      downloadFile(`${found.lecture.id}-achkych.txt`, lib.answerKeyText(found.module, found.lecture));
      return;
    }
    if (button.dataset.download === "material" && found) {
      const item = found.lecture.materials[Number(button.dataset.material)];
      if (item && item.type === "text") downloadFile(item.filename, item.body);
      return;
    }
    if (button.dataset.download === "resource") {
      const resource = course.resources.find((item) => item.id === button.dataset.resource);
      if (resource?.download) downloadFile(resource.download.filename, resource.download.body);
      return;
    }
    if (button.dataset.quizNext) {
      const key = button.dataset.quizNext;
      const lecture = lib.findByKey(course, key);
      const run = quizRuns.get(key);
      if (!lecture || !run || run.phase !== "feedback") return;
      const total = lecture.lecture.quiz.length;
      if (run.index + 1 >= total) {
        const score = lecture.lecture.quiz.reduce((sum, question, index) => sum + (run.answers[index] === question.answer ? 1 : 0), 0);
        run.phase = "done";
        run.score = score;
        lib.recordQuiz(state, key, score, total);
        state.unsaved = auth.currentUser() ? !persist() : false;
        render({ keepScroll: true, focus: ".quiz-score" });
      } else {
        run.index += 1;
        run.phase = "ask";
        render({ keepScroll: true, focus: ".quiz-legend" });
      }
      return;
    }
    if (button.dataset.retry) {
      quizRuns.set(button.dataset.retry, { index: 0, phase: "ask", answers: [] });
      render({ keepScroll: true, focus: "#quiz" });
      return;
    }
    if (button.dataset.resetAsk) {
      const panel = document.getElementById("reset-panel");
      panel.hidden = false;
      panel.querySelector("button")?.focus();
      return;
    }
    if (button.dataset.resetNo) {
      document.getElementById("reset-panel").hidden = true;
      return;
    }
    if (button.dataset.resetYes) {
      const theme = state.theme;
      state = lib.emptyState();
      state.theme = theme;
      quizRuns.clear();
      persist();
      render({ focus: "h1" });
    }
  });

  document.addEventListener("change", (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || input.type !== "radio") return;
    const quiz = input.closest("[data-quiz]");
    if (!quiz || input.disabled) return;
    const key = quiz.dataset.quiz;
    const run = quizRuns.get(key) || { index: 0, phase: "ask", answers: [] };
    if (run.phase !== "ask") return;
    run.answers[run.index] = Number(input.value);
    run.phase = "feedback";
    quizRuns.set(key, run);
    render({ keepScroll: true, focus: ".q-feedback" });
  });

  document.addEventListener("submit", async (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.matches("[data-auth-form]")) return;
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    guestProgress = { opened: state.opened, quizzes: state.quizzes };
    const result = form.dataset.authForm === "register"
      ? await auth.register(data)
      : await auth.login(data.email, data.password);
    if (!result.ok) {
      guestProgress = { opened: Object.create(null), quizzes: Object.create(null) };
      form.querySelectorAll("[data-error-for]").forEach((node) => {
        node.textContent = result.errors[node.dataset.errorFor] || "";
      });
      form.querySelectorAll("input, select").forEach((input) => {
        input.setAttribute("aria-invalid", result.errors[input.name] ? "true" : "false");
      });
      form.querySelector("[aria-invalid='true']")?.focus();
      return;
    }
    applySession();
    persist();
    if ((location.hash || "#/") !== "#/moduldar") location.hash = "#/moduldar";
    render();
  });

  window.addEventListener("hashchange", () => render());
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (!state.theme) applyTheme();
  });

  applyTheme();
  render();
})();
