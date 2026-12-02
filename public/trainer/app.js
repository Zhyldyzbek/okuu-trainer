import { safeText, trainingRequest } from "./client-common.js";
import { renderReports } from "./reports.js";

const main = document.querySelector("main");
const accountTools = document.querySelector("#account-tools");
const mixed = { id: "mixed", title: "Аралаш тест", shortTitle: "Аралаш тест" };
const letters = ["А", "Б", "В", "Г"];
let session = null;
let state;
let subjects = [];
let lectures = {};
let reading = new Map();
let progress = {};
let pendingStart = null;
let starting = false;

async function initialize() {
  try {
    state = await trainingRequest();
    subjects = state.subjects || [];
    lectures = state.lectures || {};
    reading = new Map((state.reading || []).map(item => [item.lecture_id, item]));
    progress = state.best || {};
    renderAccountTools();
    renderRoute(false);
  } catch {
    main.innerHTML = '<section class="account-shell"><h1 tabindex="-1">Окуу тренери</h1><p role="alert">Сайтка туташуу үзүлдү. Кайра аракет кылыңыз.</p><button class="button button-dark" type="button" data-reload>Кайра жүктөө</button></section>';
  }
}

function signInHref() {
  return `/auth/github?return_to=${encodeURIComponent("/" + window.location.hash)}`;
}

function renderAccountTools() {
  if (!state.user) {
    accountTools.innerHTML = `<a class="button button-subtle" href="${safeText(signInHref())}" target="_top">Кирүү</a>`;
    return;
  }
  accountTools.innerHTML = `
    ${state.profile ? '<a href="#progress">Менин жыйынтыгым</a>' : ""}
    ${state.user.isAdmin ? '<a href="#reports">Мугалимдин панели</a>' : ""}
    <form method="post" action="/auth/logout"><button type="submit" class="text-button">Чыгуу</button></form>`;
}

function renderLogin(focus) {
  const reason = new URLSearchParams(window.location.search).get("login_error");
  const notices = {
    invite: "Бул GitHub аккаунтуна кирүү уруксаты берилген жок. Мугалимден уруксат сураңыз.",
    state: "Кирүү өтүнүчүнүн мөөнөтү бүттү же браузер кирүү маалыматын сактаган жок. Кайра аракет кылыңыз.",
    setup: "GitHub аркылуу кирүү азырынча туташтырыла элек.",
    credentials: "GitHub сайттын кирүү ачкычын кабыл алган жок. Сайттын ээси жөндөөнү текшериши керек.",
    callback: "GitHub'дан сайтка кайтуу дареги туура эмес. Сайттын ээси жөндөөнү текшериши керек.",
    email: "Адегенде GitHub аккаунтуңуздагы электрондук почтаңызды ырастап коюңуз.",
    github: "GitHub аккаунтун текшерүү аяктаган жок. Кайра аракет кылыңыз.",
    service: "Кирүү кызматы убактылуу иштебей жатат. Кайра аракет кылыңыз.",
    storage: "Сайт кирүү маалыматын сактай алган жок. Кайра аракет кылыңыз.",
  };
  const notice = Object.hasOwn(notices, reason) ? notices[reason] : "";
  main.innerHTML = `<section class="account-shell">
    <h1 tabindex="-1">Жеке аккаунт менен кириңиз</h1>
    <p>Лекциялар жана тест жыйынтыктары аккаунтуңузга сакталат. Алгач GitHub аккаунтуңуз менен кириңиз, анан аты-жөнүңүздү каттаңыз.</p>
    ${notice ? `<p role="alert">${safeText(notice)}</p>` : ""}
    <a class="button button-dark" href="${safeText(signInHref())}" target="_top">GitHub менен кирүү</a>
  </section>`;
  if (focus) headingFocus();
}

function renderRegistration(focus) {
  main.innerHTML = `<section class="account-shell">
    <h1 tabindex="-1">Катталууну аяктаңыз</h1>
    <p>Аты-жөнүңүз, GitHub логиниңиз, лекцияны окуу белгилери жана тест жыйынтыктары сайттын ээсине көрүнөт.</p>
    <form class="registration-form">
      <label for="registration-name">Аты-жөнүңүз</label>
      <input id="registration-name" name="name" autocomplete="name" required minlength="2" maxlength="90" value="${safeText(state.user.name.slice(0, 90))}">
      <button class="button button-dark" type="submit">Катталуу</button>
      <p class="action-error" role="alert" hidden></p>
    </form>
  </section>`;
  if (focus) headingFocus();
  const form = main.querySelector("form");
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      state.profile = await trainingRequest("", { type: "profile", name: new FormData(form).get("name") });
      renderAccountTools();
      renderRoute();
    } catch (error) {
      const notice = form.querySelector(".action-error");
      notice.textContent = error.message;
      notice.hidden = false;
      button.disabled = false;
    }
  });
}

function showActionError(owner, message) {
  let notice = owner.querySelector(".action-error");
  if (!notice) {
    notice = document.createElement("p");
    notice.className = "action-error";
    notice.setAttribute("role", "alert");
    owner.append(notice);
  }
  notice.textContent = message;
}

function headingFocus() {
  const heading = main.querySelector("h1");
  heading.focus();
}

function sourceLink(source) {
  if (!source) return "";
  const [label, href] = source;
  return `<a class="source-link" href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;
}

function sectionIcon(icon) {
  const glyphs = { code: "&lt;/&gt;", book: "▤", scales: "⚖" };
  return `<span class="section-icon icon-${icon}" aria-hidden="true">${glyphs[icon]}</span>`;
}

function renderHome(shouldFocus = true) {
  session = null;
  const cards = subjects.map(subject => {
    const total = subject.total;
    const score = progress[subject.id];
    const result = Number.isInteger(score) && score >= 0 && score <= total
      ? `Мыкты жыйынтык ${score}/${total}`
      : `${total} суроо`;
    return `<article class="subject-card">
      ${sectionIcon(subject.icon)}
      <h3>${subject.title}</h3>
      <p>${subject.summary}</p>
      <div class="subject-meta">${lectures[subject.id].length} лекция · ${result}</div>
      <div class="subject-actions">
        <a class="button button-dark" href="${lecturePath(subject)}">Лекциялар<span class="sr-only"> · ${subject.title}</span></a>
        <button class="button button-subtle" type="button" data-start="${subject.id}">Тест<span class="sr-only"> · ${subject.title}</span></button>
      </div>
    </article>`;
  }).join("");

  main.innerHTML = `<section class="hero" aria-labelledby="home-heading">
    <div class="hero-copy">
      <h1 id="home-heading" tabindex="-1">Лекциялар жана тесттер</h1>
      <p>Мугалимдер үчүн информатика, Кыргызстандын тарыхы жана педагогдордун укугу боюнча материалдар.</p>
      <button class="button button-accent" type="button" data-start="mixed">Аралаш тестти баштоо</button>
    </div>
    <div class="hero-art" aria-hidden="true">
      <div class="art-orbit"></div>
      <div class="art-card art-laws"><span class="art-scales">⚖</span><i></i><i></i></div>
      <div class="art-card art-book"><div class="art-page"><i></i><i></i><i></i></div><div class="art-page"><i></i><i></i><i></i></div></div>
      <div class="art-card art-code"><div class="art-toolbar"><i></i><i></i><i></i></div><span>&lt;/&gt;</span></div>
    </div>
  </section>
  <section class="subjects" aria-labelledby="subjects-heading">
    <div class="section-head">
      <h2 id="subjects-heading">Багыт тандаңыз</h2>
    </div>
    <div class="subject-grid">${cards}</div>
  </section>`;
  if (shouldFocus) headingFocus();
}

function lecturePath(subject, lesson) {
  const path = `#lectures/${subject.id}`;
  return lesson ? `${path}/${lesson.id}` : path;
}

function renderRoute(shouldFocus = true) {
  if (!state) return;
  if (!state.user) {
    renderLogin(shouldFocus);
    return;
  }
  const [page, ...parts] = window.location.hash.slice(1).split("/");
  if (page === "reports" || page === "participant" || (page === "progress" && state.profile)) {
    session = null;
    void renderReports(main, page, parts, subjects, lectures, shouldFocus);
    return;
  }
  if (!state.profile) {
    renderRegistration(shouldFocus);
    return;
  }
  const [subjectId, lectureId] = parts;
  const subject = subjects.find(item => item.id === subjectId);
  if (page !== "lectures" || !subject) {
    renderHome(shouldFocus);
    return;
  }

  session = null;
  const items = lectures[subject.id];
  const lecture = items.find(item => item.id === lectureId);
  if (lecture) renderLecture(subject, items, lecture);
  else renderLectureList(subject, items);
  if (shouldFocus) headingFocus();
}

function renderLectureList(subject, items) {
  const links = items.map(lesson => `<li>
    <a class="lecture-entry" href="${lecturePath(subject, lesson)}">
      <h2>${lesson.title}</h2>
      <p>${lesson.intro}</p>
      ${reading.get(lesson.id)?.completed_at ? '<span class="read-label">Окудум деп белгиленген</span>' : ""}
    </a>
  </li>`).join("");

  main.innerHTML = `<div class="lectures-shell">
    <a class="text-button" href="#main" data-home>Бөлүмдөргө кайтуу</a>
    <section class="lecture-series">
      <div>
        ${sectionIcon(subject.icon)}
        <h1 tabindex="-1">${subject.title}</h1>
        <p>${subject.summary}</p>
      </div>
      <button class="button button-subtle" type="button" data-start="${subject.id}">Бөлүмдүн тести</button>
    </section>
    <ol class="lecture-index" aria-label="Лекциялар">${links}</ol>
  </div>`;
}

function renderLecture(subject, items, lecture) {
  const sections = lecture.sections.map(section => `<section class="reader-section">
    <h2>${section.title}</h2>
    ${section.paragraphs.map(paragraph => `<p>${safeText(paragraph)}</p>`).join("")}
    ${section.code ? `<pre><code>${safeText(section.code)}</code></pre>` : ""}
  </section>`).join("");
  const sidebar = items.map(item => `<li><a href="${lecturePath(subject, item)}"${item === lecture ? ' aria-current="page"' : ""}>${item.title}</a></li>`).join("");
  const next = items[items.indexOf(lecture) + 1];
  const sources = lecture.sources.map(sourceLink).join("");
  const [prompt, answer] = lecture.practice;
  const read = Boolean(reading.get(lecture.id)?.completed_at);

  main.innerHTML = `<div class="lectures-shell">
    <a class="text-button" href="${lecturePath(subject)}">${subject.shortTitle} · Лекциялар</a>
    <div class="lecture-layout">
      <article class="reader-card">
        <h1 tabindex="-1">${lecture.title}</h1>
        <p class="reader-intro">${lecture.intro}</p>
        ${sections}
        <section class="reader-section">
          <h2>${subject.id === "rights" ? "Кесиптештер менен талкуу" : "Сабакта колдонуу"}</h2>
          <p>${safeText(lecture.teacherUse)}</p>
        </section>
        <section class="lecture-practice">
          <h2>Өзүңүздү текшериңиз</h2>
          <p>${safeText(prompt)}</p>
          <details><summary>Жоопту көрүү</summary><p>${safeText(answer)}</p></details>
        </section>
        <section class="lecture-sources"><h2>Булактар</h2>${sources}</section>
        <div class="lecture-actions">
          <button class="button button-subtle" type="button" data-mark-read${read ? " disabled" : ""}>${read ? "Окудум деп белгиленди" : "Окудум деп белгилөө"}</button>
          ${next ? `<a class="button button-subtle" href="${lecturePath(subject, next)}">Кийинки лекция</a>` : ""}
          <button class="button button-dark" type="button" data-start="${subject.id}">Бөлүмдүн тести</button>
        </div>
      </article>
      <nav class="lecture-nav" aria-label="Бул бөлүмдөгү лекциялар">
        <h2>Бул бөлүмдөгү лекциялар</h2>
        <ol>${sidebar}</ol>
      </nav>
    </div>
  </div>`;
  const mark = main.querySelector("[data-mark-read]");
  mark.addEventListener("click", async () => {
    mark.disabled = true;
    mark.parentElement.querySelector(".action-error")?.remove();
    try {
      const data = await trainingRequest("", { type: "lecture", lectureId: lecture.id, completed: true });
      reading.set(lecture.id, data.reading);
      mark.textContent = "Окудум деп белгиленди";
    } catch (error) {
      showActionError(mark.parentElement, error.message);
      mark.disabled = false;
    }
  });
  if (!reading.has(lecture.id)) {
    void trainingRequest("", { type: "lecture", lectureId: lecture.id, completed: false })
      .then(data => {
        if (!reading.get(lecture.id)?.completed_at) reading.set(lecture.id, data.reading);
      })
      .catch(() => {});
  }
}

function quizBackButton() {
  return session.fromLecture
    ? '<button type="button" class="text-button" data-return-to-lecture>Лекцияга кайтуу</button>'
    : '<button type="button" class="text-button" data-home>Бөлүмдөргө кайтуу</button>';
}

async function startQuiz(id, button) {
  if (starting) return;
  const subject = subjects.find(item => item.id === id) || mixed;
  if (pendingStart?.quizId !== subject.id) pendingStart = { id: crypto.randomUUID(), quizId: subject.id };
  starting = true;
  button.disabled = true;
  try {
    const attempt = await trainingRequest("", { type: "start", ...pendingStart });
    pendingStart = null;
    if (!button.isConnected) return;
    session = {
      ...attempt,
      subject,
      fromLecture: window.location.hash.startsWith("#lectures/"),
      index: attempt.responses.length,
    };
    if (attempt.result) renderResult();
    else renderQuestion();
  } catch (error) {
    if (button.isConnected) showActionError(button.parentElement, error.message);
  } finally {
    starting = false;
    button.disabled = false;
  }
}

function renderQuestion() {
  const { subject, questions, index } = session;
  const activeSession = session;
  const question = questions[index];
  const choices = question.answers.map((answer, position) => `<label class="choice">
    <input type="radio" name="answer" value="${position}">
    <span class="choice-letter" aria-hidden="true">${letters[position]}</span>
    <span class="choice-text">${safeText(answer)}</span>
  </label>`).join("");

  main.innerHTML = `<div class="quiz-shell">
    ${quizBackButton()}
    <article class="quiz-card">
      <div class="quiz-step">
        <span>${subject === mixed ? question.topic : subject.title}</span>
        <span>Суроо ${index + 1} / ${questions.length}</span>
      </div>
      <progress aria-label="Тесттин жүрүшү" max="${questions.length}" value="${index}"></progress>
      <h1 id="question-title" tabindex="-1">${safeText(question.prompt)}</h1>
      <form>
        <fieldset aria-labelledby="question-title">${choices}</fieldset>
        <div id="response" class="feedback" tabindex="-1" role="status" hidden></div>
        <div class="quiz-next"><button class="button button-dark" type="submit" disabled>Жоопту текшерүү</button></div>
      </form>
    </article>
  </div>`;
  headingFocus();

  const form = main.querySelector("form");
  const submit = form.querySelector("button");
  let saving = false;
  form.addEventListener("change", () => { if (!saving) submit.disabled = false; });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (saving) return;
    if (session.responses.length > index) {
      session.index++;
      if (session.index === questions.length) renderResult();
      else renderQuestion();
      return;
    }
    const answerIndex = new FormData(form).get("answer");
    if (answerIndex === null) return;
    saving = true;
    submit.disabled = true;
    form.querySelector(".action-error")?.remove();
    let answer;
    try {
      answer = await trainingRequest("", { type: "answer", id: activeSession.id, position: index, selected: Number(answerIndex) });
    } catch (error) {
      if (form.isConnected) showActionError(form, error.message);
      return;
    } finally {
      saving = false;
      submit.disabled = false;
    }
    if (session !== activeSession || !form.isConnected) return;
    const { response, result } = answer;
    session.responses.push(response);
    session.result = result;
    form.querySelectorAll(".choice").forEach((choice, position) => {
      const radio = choice.querySelector("input");
      radio.checked = position === response.selected;
      if (position === response.correct) choice.classList.add("correct");
      else if (position === response.selected) choice.classList.add("incorrect");
    });
    form.querySelector("fieldset").disabled = true;
    main.querySelector("progress").value = index + 1;
    const feedback = document.querySelector("#response");
    feedback.hidden = false;
    feedback.classList.add(response.isCorrect ? "feedback-correct" : "feedback-incorrect");
    feedback.innerHTML = `<strong>${response.isCorrect ? "Туура!" : "Туура жооп — " + safeText(question.answers[response.correct])}</strong><p>${safeText(response.explanation)}</p>${sourceLink(response.source)}`;
    submit.textContent = index + 1 === questions.length ? "Жыйынтыкты көрүү" : "Кийинки суроо";
    feedback.focus();
  });
}

function renderResult() {
  const { subject, questions, responses, result } = session;
  const score = result.score;
  progress[subject.id] = Math.max(Number(progress[subject.id]) || 0, score);

  const mistakes = questions.map((question, index) => {
    const response = responses[index];
    if (response.isCorrect) return "";
    return `<details class="review-item">
      <summary>${safeText(question.prompt)}</summary>
      <div class="review-copy">
        <p>Сиздин жообуңуз — ${safeText(question.answers[response.selected])}</p>
        <p><strong>Туура жооп — ${safeText(question.answers[response.correct])}</strong></p>
        <p>${safeText(response.explanation)}</p>
        ${sourceLink(response.source)}
      </div>
    </details>`;
  }).join("");

  main.innerHTML = `<div class="quiz-shell">
    ${quizBackButton()}
    <article class="quiz-card result-card">
      <p class="result-subject">${subject.title}</p>
      <h1 tabindex="-1">Тесттин жыйынтыгы</h1>
      <p class="score"><strong>${score}</strong><span> / ${questions.length}</span></p>
      <p class="result-note">${score === questions.length ? "Бардык жооптор туура." : `${questions.length - score} суроого туура эмес жооп бердиңиз.`}</p>
      <div class="result-actions">
        <button class="button button-dark" type="button" data-start="${subject.id}">Кайра баштоо</button>
        <button class="button button-subtle" type="button" data-home>Башка бөлүм тандоо</button>
      </div>
      ${mistakes ? `<section class="review"><h2>Жоопторду карап чыгуу</h2>${mistakes}</section>` : ""}
    </article>
  </div>`;
  headingFocus();
}

document.addEventListener("click", event => {
  const start = event.target.closest("[data-start]");
  if (start) {
    void startQuiz(start.dataset.start, start);
    return;
  }
  if (event.target.closest("[data-reload]")) {
    void initialize();
    return;
  }
  if (event.target.closest(".skip-link")) {
    event.preventDefault();
    main.focus();
    return;
  }
  if (event.target.closest("[data-return-to-lecture]")) {
    renderRoute();
    return;
  }
  if (event.target.closest("[data-home]")) {
    event.preventDefault();
    if (window.location.hash) window.location.hash = "";
    else renderRoute();
  }
});

window.addEventListener("hashchange", () => renderRoute());
void initialize();
