import { safeText, timeLabel, trainingRequest } from "./client-common.js";

const pageSize = 30;
let search = "";
let requestNumber = 0;

function pager(offset, hasMore, route) {
  return `<nav class="report-pagination" aria-label="Отчёт барактары">
    ${offset ? `<a class="button button-subtle" href="#${route}/${Math.max(0, offset - pageSize)}">Мурунку бет</a>` : ""}
    ${hasMore ? `<a class="button button-subtle" href="#${route}/${offset + pageSize}">Кийинки бет</a>` : ""}
  </nav>`;
}

function participantList(result, offset, totalLectures) {
  const rows = result.items.map(person => `<tr>
    <th scope="row">
      <a href="#participant/${encodeURIComponent(person.user_id)}">${safeText(person.display_name)}</a>
      <span>${safeText(person.account)}</span>
    </th>
    <td>${person.lectures_completed} / ${totalLectures}</td>
    <td>${person.attempts_completed}</td>
    <td>${person.attempts_started}</td>
    <td>${person.last_score ? safeText(person.last_score) : "—"}</td>
  </tr>`).join("");

  return `<section class="report-shell">
    <h1 tabindex="-1">Мугалимдин панели</h1>
    <form class="report-search">
      <label for="participant-search">Катышуучунун аты же GitHub логини</label>
      <div>
        <input id="participant-search" name="search" type="search" value="${safeText(search)}" maxlength="100">
        <button class="button button-dark" type="submit">Издөө</button>
      </div>
    </form>
    ${rows ? `<div class="report-table"><table>
      <thead><tr><th scope="col">Катышуучу</th><th scope="col">Окудум деп белгилеген</th><th scope="col">Аяктаган тесттер</th><th scope="col">Аракеттер</th><th scope="col">Акыркы балл</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>` : `<p class="report-empty">${search ? "Издөөгө туура келген катышуучу табылган жок." : "Катталган катышуучулар азырынча жок."}</p>`}
    ${pager(offset, result.hasMore, "reports")}
  </section>`;
}

function participantReport(result, subjects, lectures, personId, offset) {
  const reading = new Map(result.reading.map(item => [item.lecture_id, item]));
  const completed = result.reading.filter(item => item.completed_at !== null).length;
  const catalogSize = Object.values(lectures).flat().length;
  const readingRows = subjects.flatMap(subject => lectures[subject.id].map(lecture => {
    const entry = reading.get(lecture.id);
    const status = entry?.completed_at ? "Окудум деп белгилеген" : entry ? "Ачкан" : "Ача элек";
    return `<tr>
      <th scope="row">${lecture.title}<span>${subject.shortTitle}</span></th>
      <td>${status}</td>
      <td>${entry ? `<span>Ачылган ${timeLabel(entry.opened_at)}</span>${entry.completed_at ? `<span>Белгиленген ${timeLabel(entry.completed_at)}</span>` : ""}` : "—"}</td>
    </tr>`;
  })).join("");
  const attempts = result.attempts.map(attempt => {
    const subject = subjects.find(item => item.id === attempt.quizId);
    const title = subject?.title || "Аралаш тест";
    const mistakes = attempt.mistakes.map(mistake => `<li>
      <strong>${safeText(mistake.prompt)}</strong>
      <span>Берген жооп — ${safeText(mistake.selected)}</span>
      <span>Туура жооп — ${safeText(mistake.correct)}</span>
    </li>`).join("");
    return `<details class="report-attempt">
      <summary><strong>${title}</strong> <span>${attempt.completedAt ? "Аяктаган" : "Аяктаган жок"} · ${attempt.score}/${attempt.total} балл · ${timeLabel(attempt.startedAt)}</span></summary>
      <div class="attempt-details">
        <p>${attempt.answeredCount} суроого жооп берилген. ${attempt.mistakes.length} ката.</p>
        ${mistakes ? `<ul>${mistakes}</ul>` : ""}
      </div>
    </details>`;
  }).join("");
  const route = personId ? `participant/${encodeURIComponent(personId)}` : "progress";
  return `<section class="report-shell">
    ${personId ? '<a class="text-button" href="#reports">Катышуучуларга кайтуу</a>' : ""}
    <h1 tabindex="-1">${personId ? safeText(result.displayName) : "Менин жыйынтыгым"}</h1>
    ${personId ? `<p class="report-subtitle">${safeText(result.account)}</p>` : ""}
    <h2>Лекциялар · ${completed} / ${catalogSize}</h2>
    <div class="report-table"><table>
      <thead><tr><th scope="col">Лекция</th><th scope="col">Абалы</th><th scope="col">Убактысы</th></tr></thead>
      <tbody>${readingRows}</tbody>
    </table></div>
    <h2>Тест аракеттери</h2>
    ${attempts || '<p class="report-empty">Азырынча тест аракети жок.</p>'}
    ${pager(offset, result.hasMore, route)}
  </section>`;
}

export async function renderReports(main, page, parts, subjects, lectures, focus) {
  const expectedHash = window.location.hash;
  const thisRequest = ++requestNumber;
  main.innerHTML = '<p class="load-note" role="status">Жүктөлүүдө…</p>';
  try {
    const personId = page === "participant" ? decodeURIComponent(parts[0] || "") : "";
    const rawOffset = Number(parts[page === "participant" ? 1 : 0]);
    const offset = Number.isInteger(rawOffset) && rawOffset >= 0 && rawOffset <= 100000 ? rawOffset : 0;
    const params = new URLSearchParams({ view: page === "reports" ? "participants" : "report", offset: String(offset) });
    if (page === "reports" && search) params.set("search", search);
    if (personId) params.set("user", personId);
    const result = await trainingRequest(`?${params}`);
    if (expectedHash !== window.location.hash || thisRequest !== requestNumber) return;
    main.innerHTML = page === "reports"
      ? participantList(result, offset, Object.values(lectures).flat().length)
      : participantReport(result, subjects, lectures, personId, offset);
    main.querySelector(".report-search")?.addEventListener("submit", event => {
      event.preventDefault();
      search = String(new FormData(event.currentTarget).get("search")).trim();
      if (offset) window.location.hash = "reports";
      else void renderReports(main, page, [], subjects, lectures, true);
    });
    if (focus) main.querySelector("h1").focus();
  } catch (error) {
    if (expectedHash !== window.location.hash || thisRequest !== requestNumber) return;
    main.innerHTML = `<section class="report-shell"><h1 tabindex="-1">Жыйынтыктар</h1><p role="alert">${safeText(error.message)}</p><a href="#main" data-home>Башкы бетке кайтуу</a></section>`;
    if (focus) main.querySelector("h1").focus();
  }
}
