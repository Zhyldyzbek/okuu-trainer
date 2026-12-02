"use strict";

(function (root) {
  const STORAGE_KEY = "taryh-mugalimi-v1";

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));
  }

  function safeUrl(url) {
    if (typeof url !== "string") return "";
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.href;
    } catch {
      return "";
    }
    return "";
  }

  function safeFilename(name) {
    if (typeof name === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*\.txt$/.test(name)) return name;
    return "material.txt";
  }

  function lectureKey(moduleId, lectureId) {
    return `${moduleId}/${lectureId}`;
  }

  function flatLectures(course) {
    const list = [];
    (course.modules || []).forEach((module, moduleIndex) => {
      (module.lectures || []).forEach((lecture, lectureIndex) => {
        list.push({ module, lecture, moduleIndex, lectureIndex });
      });
    });
    return list;
  }

  function findLecture(course, moduleId, lectureId) {
    return flatLectures(course).find((item) => item.module.id === moduleId && item.lecture.id === lectureId) || null;
  }

  function findByKey(course, key) {
    const [moduleId, lectureId] = String(key || "").split("/");
    return findLecture(course, moduleId, lectureId);
  }

  function neighbors(course, moduleId, lectureId) {
    const list = flatLectures(course);
    const index = list.findIndex((item) => item.module.id === moduleId && item.lecture.id === lectureId);
    return {
      prev: index > 0 ? list[index - 1] : null,
      next: index >= 0 && index < list.length - 1 ? list[index + 1] : null,
      index,
      total: list.length,
    };
  }

  function emptyState() {
    return { name: "", theme: "", opened: Object.create(null), quizzes: Object.create(null) };
  }

  function copyPlain(value) {
    const out = Object.create(null);
    if (!value || typeof value !== "object" || Array.isArray(value)) return out;
    Object.keys(value).forEach((key) => {
      if (key === "__proto__" || key === "constructor" || key === "prototype") return;
      out[key] = value[key];
    });
    return out;
  }

  function normalizeState(raw) {
    const state = emptyState();
    if (!raw || typeof raw !== "object") return state;
    if (typeof raw.name === "string") state.name = raw.name.trim().slice(0, 80);
    if (raw.theme === "light" || raw.theme === "dark") state.theme = raw.theme;
    const opened = copyPlain(raw.opened);
    Object.keys(opened).forEach((key) => {
      const at = Number(opened[key]);
      if (key.includes("/") && Number.isFinite(at)) state.opened[key] = at;
    });
    const quizzes = copyPlain(raw.quizzes);
    Object.keys(quizzes).forEach((key) => {
      const entry = quizzes[key];
      if (!entry || typeof entry !== "object" || !key.includes("/")) return;
      const best = Number(entry.best);
      const total = Number(entry.total);
      const last = Number(entry.last);
      const at = Number(entry.at);
      if (!Number.isInteger(best) || !Number.isInteger(total) || total < 1 || best < 0 || best > total) return;
      state.quizzes[key] = {
        best,
        total,
        last: Number.isInteger(last) ? Math.min(Math.max(last, 0), total) : best,
        at: Number.isFinite(at) ? at : 0,
      };
    });
    return state;
  }

  function loadState(storage) {
    const store = storage || root.localStorage;
    try {
      return normalizeState(JSON.parse(store.getItem(STORAGE_KEY) || "null"));
    } catch {
      return emptyState();
    }
  }

  function saveState(state, storage) {
    const store = storage || root.localStorage;
    try {
      store.setItem(STORAGE_KEY, JSON.stringify({
        name: state.name,
        theme: state.theme,
        opened: state.opened,
        quizzes: state.quizzes,
      }));
      return true;
    } catch {
      return false;
    }
  }

  function isPassing(score, total) {
    return total > 0 && score * 3 >= total * 2;
  }

  function passingMark(total) {
    if (total < 1) return 1;
    return Math.ceil((total * 2) / 3);
  }

  function statusFor(state, key) {
    const quiz = state.quizzes[key];
    if (quiz && isPassing(quiz.best, quiz.total)) return { id: "done", label: "Өздөштүрүлдү" };
    if (quiz) return { id: "retry", label: "Кайралоо керек" };
    if (state.opened[key]) return { id: "opened", label: "Ачылган" };
    return { id: "new", label: "Ачыла элек" };
  }

  function summarize(course, state) {
    const list = flatLectures(course);
    let mastered = 0;
    let opened = 0;
    const modules = (course.modules || []).map((module) => {
      let moduleMastered = 0;
      (module.lectures || []).forEach((lecture) => {
        const status = statusFor(state, lectureKey(module.id, lecture.id));
        if (status.id === "done") moduleMastered += 1;
        if (status.id !== "new") opened += 1;
      });
      mastered += moduleMastered;
      return { id: module.id, title: module.title, total: (module.lectures || []).length, mastered: moduleMastered };
    });
    const next = list.find((item) => statusFor(state, lectureKey(item.module.id, item.lecture.id)).id !== "done") || null;
    return {
      lectureCount: list.length,
      mastered,
      opened,
      percent: list.length ? Math.round((mastered / list.length) * 100) : 0,
      modules,
      next,
    };
  }

  function recordQuiz(state, key, score, total) {
    const prev = state.quizzes[key];
    const best = Math.min(total, prev ? Math.max(prev.best, score) : score);
    state.quizzes[key] = { best, total, last: score, at: Date.now() };
    return state;
  }

  function handoutText(module, lecture) {
    const lines = [
      "ТАРЫХ МУГАЛИМИ",
      `Модуль: ${module.title}`,
      `Лекция: ${lecture.title}`,
      `Убакыт: ${lecture.minutes} мүнөт`,
      "",
      "КЫСКАЧА",
      lecture.summary,
      "",
      "МАКСАТТАР",
      ...lecture.goals.map((goal, index) => `${index + 1}. ${goal}`),
      "",
      "НЕГИЗГИ ОЙЛОР",
    ];
    lecture.sections.forEach((section) => {
      lines.push(section.title);
      section.paragraphs.forEach((paragraph) => lines.push(paragraph, ""));
    });
    lines.push("САБАКТА КОЛДОНУУ", lecture.classroom, "");
    return lines.join("\n");
  }

  function answerKeyText(module, lecture) {
    const lines = [
      "ӨЗҮН-ӨЗҮ ТЕКШЕРҮҮНҮН АЧКЫЧЫ",
      `Модуль: ${module.title}`,
      `Лекция: ${lecture.title}`,
      "Бул барак мугалим үчүн. Жоопторду окуучуга алдын ала бербеңиз.",
      "",
    ];
    lecture.quiz.forEach((question, index) => {
      lines.push(`${index + 1}. ${question.prompt}`);
      lines.push(`Туура жооп: ${question.choices[question.answer]}`);
      lines.push(`Түшүндүрмө: ${question.feedback}`, "");
    });
    return lines.join("\n");
  }

  function isId(value) {
    return typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
  }

  function validateCourse(course) {
    const errors = [];
    if (!course || typeof course !== "object") return ["COURSE объекти табылган жок."];
    ["title", "eyebrow", "headline", "lead"].forEach((field) => {
      if (typeof course[field] !== "string" || !course[field].trim()) errors.push(`«${field}» талаасы толтурулсун.`);
    });
    if (!course.author || typeof course.author.name !== "string" || !course.author.name.trim()) {
      errors.push("Автордун аты-жөнү жазылсын.");
    }
    if (!Array.isArray(course.purpose) || course.purpose.length === 0) errors.push("Курстун максаты жазылсын.");
    if (!Array.isArray(course.modules) || course.modules.length === 0) {
      errors.push("Модулдар тизмеси бош.");
      return errors;
    }
    const seen = new Set();
    course.modules.forEach((module) => {
      if (!module || !isId(module.id)) {
        errors.push("Модулдун id талаасы латын тамгалары менен жазылсын.");
        return;
      }
      if (seen.has(module.id)) errors.push(`«${module.id}» модулу кайталанып калган.`);
      seen.add(module.id);
      if (typeof module.title !== "string" || !module.title.trim()) errors.push(`«${module.id}»: аталышы жок.`);
      if (!Array.isArray(module.lectures) || module.lectures.length === 0) {
        errors.push(`«${module.id}»: лекция кошулсун.`);
        return;
      }
      module.lectures.forEach((lecture) => validateLecture(module, lecture, seen, errors));
    });
    if (!Array.isArray(course.resources)) errors.push("resources тизмеси жок.");
    else course.resources.forEach((resource) => validateResource(resource, errors));
    (course.contacts?.links || []).forEach((link) => {
      if (!safeUrl(link.href)) errors.push(`Байланыш шилтемеси туура эмес: ${link.label || link.href}`);
    });
    return errors;
  }

  function validateLecture(module, lecture, seen, errors) {
    const where = lecture && lecture.id ? lecture.id : module.id;
    if (!lecture || !isId(lecture.id)) {
      errors.push(`«${module.id}»: лекциянын id талаасын текшериңиз.`);
      return;
    }
    const key = lectureKey(module.id, lecture.id);
    if (seen.has(key)) errors.push(`«${key}» лекциясы кайталанып калган.`);
    seen.add(key);
    if (typeof lecture.title !== "string" || !lecture.title.trim()) errors.push(`«${key}»: аталышы жок.`);
    if (!Number.isInteger(lecture.minutes) || lecture.minutes < 5) errors.push(`«${key}»: minutes талаасына мүнөт жазылсын.`);
    if (typeof lecture.summary !== "string" || !lecture.summary.trim()) errors.push(`«${key}»: кыскача мазмун жок.`);
    if (typeof lecture.classroom !== "string" || !lecture.classroom.trim()) errors.push(`«${key}»: сабакта колдонуу жазылсын.`);
    if (!Array.isArray(lecture.goals) || lecture.goals.length < 2 || lecture.goals.some((goal) => typeof goal !== "string" || !goal.trim())) {
      errors.push(`«${key}»: кеминде эки максат жазылсын.`);
    }
    if (!Array.isArray(lecture.sections) || lecture.sections.length < 1) errors.push(`«${key}»: бөлүм жок.`);
    else lecture.sections.forEach((section) => {
      if (!section || typeof section.title !== "string" || !section.title.trim() || !Array.isArray(section.paragraphs) || section.paragraphs.length < 1) {
        errors.push(`«${key}»: бөлүмдүн аталышы жана тексти толтурулсун.`);
      }
    });
    if (!Array.isArray(lecture.quiz) || lecture.quiz.length < 2) errors.push(`«${key}»: кеминде эки суроо керек.`);
    else lecture.quiz.forEach((question, index) => {
      if (!question || typeof question.prompt !== "string" || !Array.isArray(question.choices) || question.choices.length < 2) {
        errors.push(`«${key}»: ${index + 1}-суроонун варианттары толук эмес.`);
        return;
      }
      if (!Number.isInteger(question.answer) || question.answer < 0 || question.answer >= question.choices.length) {
        errors.push(`«${key}»: ${index + 1}-суроонун жообу туура эмес.`);
      }
      if (typeof question.feedback !== "string" || !question.feedback.trim()) {
        errors.push(`«${key}»: ${index + 1}-суроого түшүндүрмө жазылсын.`);
      }
    });
    (lecture.materials || []).forEach((item) => {
      if (!item || (item.type !== "link" && item.type !== "text") || typeof item.title !== "string") {
        errors.push(`«${key}»: материалдын түрү link же text болсун.`);
        return;
      }
      if (item.type === "link" && !safeUrl(item.href)) errors.push(`«${key}»: материалдын шилтемеси http(s) болсун.`);
      if (item.type === "text" && (typeof item.body !== "string" || !item.body.trim() || safeFilename(item.filename) === "material.txt" && item.filename !== "material.txt")) {
        errors.push(`«${key}»: тексттик материалдын файлы латын аты менен .txt болсун.`);
      }
    });
  }

  function validateResource(resource, errors) {
    if (!resource || !isId(resource.id) || typeof resource.title !== "string" || typeof resource.summary !== "string") {
      errors.push("Методикалык материалдын id, аталышы жана кыскача баяны толтурулсун.");
      return;
    }
    (resource.links || []).forEach((link) => {
      if (!safeUrl(link.href)) errors.push(`«${resource.id}»: шилтеме туура эмес.`);
    });
    if (resource.download && (typeof resource.download.body !== "string" || !resource.download.body.trim() || (safeFilename(resource.download.filename) === "material.txt" && resource.download.filename !== "material.txt"))) {
      errors.push(`«${resource.id}»: жүктөлмө латын аты менен .txt файл болсун.`);
    }
  }

  root.TrainerLib = {
    STORAGE_KEY,
    escapeHtml,
    safeUrl,
    safeFilename,
    lectureKey,
    flatLectures,
    findLecture,
    findByKey,
    neighbors,
    emptyState,
    normalizeState,
    loadState,
    saveState,
    isPassing,
    passingMark,
    statusFor,
    summarize,
    recordQuiz,
    handoutText,
    answerKeyText,
    validateCourse,
  };
})(typeof window !== "undefined" ? window : globalThis);
