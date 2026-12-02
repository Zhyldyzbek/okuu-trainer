import { subjects } from "./questions.mjs";
import { lectures } from "./lectures.mjs";

const mixed = { id: "mixed", title: "Аралаш тест", shortTitle: "Аралаш тест" };
const catalog = subjects.map(({ questions, ...subject }) => ({ ...subject, total: questions.length }));
const lectureIds = new Set(Object.values(lectures).flat().map(lecture => lecture.id));
const pageSize = 30;

function fail(status, error) {
  return { status, body: { error } };
}

function ok(body) {
  return { status: 200, body };
}

function shuffle(values) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function prepareQuestions(quizId) {
  const subject = subjects.find(item => item.id === quizId);
  if (!subject && quizId !== mixed.id) return null;
  const items = subject
    ? subject.questions.map(question => [subject, question])
    : subjects.flatMap(item => shuffle(item.questions).slice(0, 4).map(question => [item, question]));
  return shuffle(items).map(([topic, [prompt, options, explanation, source]]) => {
    const answers = shuffle(options);
    return { topic: topic.shortTitle, prompt, answers, correct: answers.indexOf(options[0]), explanation, source };
  });
}

function getProfile(db, userId) {
  return db.prepare("SELECT user_id, display_name, account, registered_at FROM trainer_profiles WHERE user_id = ?").bind(userId).first();
}

function getAttempt(db, userId, id) {
  return db.prepare("SELECT * FROM trainer_attempts WHERE user_id = ? AND id = ?").bind(userId, id).first();
}

function readLectures(db, userId) {
  return db.prepare("SELECT lecture_id, opened_at, completed_at FROM trainer_reading WHERE user_id = ?").bind(userId).all();
}

function recordSummary(row) {
  const questions = JSON.parse(row.questions);
  const selections = JSON.parse(row.answers);
  const mistakes = selections.flatMap((selected, index) => {
    const question = questions[index];
    return selected === question.correct ? [] : [{
      prompt: question.prompt,
      selected: question.answers[selected],
      correct: question.answers[question.correct],
    }];
  });
  return {
    id: row.id,
    quizId: row.quiz_id,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    answeredCount: row.answered_count,
    total: row.total,
    score: row.score,
    mistakes,
  };
}

export async function readTraining(db, user, isAdmin, url) {
  const view = url.searchParams.get("view");
  if (!user) return view ? fail(401, "sign-in") : ok({ user: null });
  if (view === "participants") {
    if (!isAdmin) return fail(403, "restricted");
    return listParticipants(db, url);
  }
  if (view === "report") {
    const requestedUser = url.searchParams.get("user");
    if (requestedUser && requestedUser !== user.userId && !isAdmin) return fail(403, "restricted");
    return getReport(db, requestedUser || user.userId, url);
  }

  const [profile, reading, scores] = await Promise.all([
    getProfile(db, user.userId),
    readLectures(db, user.userId),
    db.prepare("SELECT quiz_id, max(score) AS best FROM trainer_attempts WHERE user_id = ? AND completed_at IS NOT NULL GROUP BY quiz_id").bind(user.userId).all(),
  ]);
  return ok({
    user: { isAdmin, name: user.fullName || "" },
    profile: profile ? { displayName: profile.display_name } : null,
    reading: reading.results,
    best: Object.fromEntries(scores.results.map(row => [row.quiz_id, row.best])),
    subjects: catalog,
    lectures,
  });
}

function offsetOf(url) {
  const value = Number(url.searchParams.get("offset") ?? 0);
  return Number.isInteger(value) && value >= 0 && value <= 100000 ? value : 0;
}

async function listParticipants(db, url) {
  const offset = offsetOf(url);
  const search = (url.searchParams.get("search") || "").trim().slice(0, 100).normalize("NFC");
  const filter = search.toLowerCase();
  const rows = await db.prepare(`
    SELECT p.user_id, p.display_name, p.account,
      (SELECT count(*) FROM trainer_reading r WHERE r.user_id = p.user_id AND r.completed_at IS NOT NULL) AS lectures_completed,
      (SELECT count(*) FROM trainer_attempts a WHERE a.user_id = p.user_id) AS attempts_started,
      (SELECT count(*) FROM trainer_attempts a WHERE a.user_id = p.user_id AND a.completed_at IS NOT NULL) AS attempts_completed,
      (SELECT a.score || '/' || a.total FROM trainer_attempts a WHERE a.user_id = p.user_id AND a.completed_at IS NOT NULL ORDER BY a.completed_at DESC, a.id LIMIT 1) AS last_score
    FROM trainer_profiles p
    WHERE instr(p.display_name_folded, ?) > 0 OR instr(lower(p.account), ?) > 0
    ORDER BY p.registered_at DESC, p.user_id
    LIMIT ? OFFSET ?
  `).bind(filter, filter, pageSize + 1, offset).all();
  return ok({ items: rows.results.slice(0, pageSize), hasMore: rows.results.length > pageSize });
}

async function getReport(db, userId, url) {
  const offset = offsetOf(url);
  const [profile, reading, attempts] = await Promise.all([
    getProfile(db, userId),
    readLectures(db, userId),
    db.prepare("SELECT * FROM trainer_attempts WHERE user_id = ? ORDER BY started_at DESC, id LIMIT ? OFFSET ?").bind(userId, pageSize + 1, offset).all(),
  ]);
  if (!profile) return fail(404, "participant-not-found");
  return ok({
    displayName: profile.display_name,
    account: profile.account,
    reading: reading.results,
    attempts: attempts.results.slice(0, pageSize).map(recordSummary),
    hasMore: attempts.results.length > pageSize,
  });
}

export async function writeTraining(db, user, input) {
  if (!user) return fail(401, "sign-in");
  if (!input || typeof input !== "object" || Array.isArray(input)) return fail(400, "invalid");
  if (input.type === "profile") {
    if (typeof input.name !== "string") return fail(400, "invalid-name");
    const name = input.name.normalize("NFC").trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 90 || /[\p{Cc}\p{Cf}]/u.test(name)) return fail(400, "invalid-name");
    await db.prepare(`
      INSERT INTO trainer_profiles (user_id, display_name, display_name_folded, account, registered_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET display_name = excluded.display_name, display_name_folded = excluded.display_name_folded, account = excluded.account
    `).bind(user.userId, name, name.toLowerCase(), user.account, Date.now()).run();
    return ok({ displayName: name });
  }
  if (!await getProfile(db, user.userId)) return fail(403, "register");
  if (input.type === "lecture") return saveLecture(db, user.userId, input);
  if (input.type === "start") return startAttempt(db, user.userId, input);
  if (input.type === "answer") return saveAnswer(db, user.userId, input);
  return fail(400, "invalid");
}

async function saveLecture(db, userId, input) {
  if (!lectureIds.has(input.lectureId) || typeof input.completed !== "boolean") return fail(400, "invalid");
  const timestamp = Date.now();
  await db.prepare(`
    INSERT INTO trainer_reading (user_id, lecture_id, opened_at, completed_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, lecture_id) DO UPDATE SET completed_at = coalesce(trainer_reading.completed_at, excluded.completed_at)
  `).bind(userId, input.lectureId, timestamp, input.completed ? timestamp : null).run();
  const row = await db.prepare("SELECT lecture_id, opened_at, completed_at FROM trainer_reading WHERE user_id = ? AND lecture_id = ?")
    .bind(userId, input.lectureId).first();
  return ok({ reading: row });
}

const validId = value => typeof value === "string" && /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value);

async function startAttempt(db, userId, input) {
  if (!validId(input.id)) return fail(400, "invalid");
  const questions = prepareQuestions(input.quizId);
  if (!questions) return fail(400, "invalid");
  await db.prepare(`
    INSERT INTO trainer_attempts (id, user_id, quiz_id, started_at, questions, answers, total)
    VALUES (?, ?, ?, ?, ?, '[]', ?)
    ON CONFLICT(id) DO NOTHING
  `).bind(input.id, userId, input.quizId, Date.now(), JSON.stringify(questions), questions.length).run();
  const row = await getAttempt(db, userId, input.id);
  if (!row || row.quiz_id !== input.quizId) return fail(409, "invalid-attempt");
  return ok({
    id: row.id,
    questions: JSON.parse(row.questions).map(({ topic, prompt, answers }) => ({ topic, prompt, answers })),
    responses: JSON.parse(row.answers).map((selected, index) => feedbackFor(row, index, selected)),
    result: row.completed_at ? { score: row.score, total: row.total } : null,
  });
}

function feedbackFor(row, index, selected) {
  const question = JSON.parse(row.questions)[index];
  return {
    selected,
    correct: question.correct,
    isCorrect: selected === question.correct,
    explanation: question.explanation,
    source: question.source,
  };
}

async function saveAnswer(db, userId, input) {
  const { id, position, selected } = input;
  if (!validId(id) || !Number.isInteger(position) || position < 0 || !Number.isInteger(selected) || selected < 0) return fail(400, "invalid");
  let row = await getAttempt(db, userId, id);
  if (!row) return fail(404, "invalid-attempt");
  const question = JSON.parse(row.questions)[position];
  if (!question || selected >= question.answers.length || position > row.answered_count) return fail(400, "invalid");
  if (position === row.answered_count) {
    const selections = JSON.parse(row.answers);
    const finishedAt = position + 1 === row.total ? Date.now() : null;
    selections.push(selected);
    await db.prepare(`
      UPDATE trainer_attempts
      SET answers = ?, answered_count = answered_count + 1, score = score + ?, completed_at = ?
      WHERE id = ? AND user_id = ? AND answered_count = ?
    `).bind(JSON.stringify(selections), selected === question.correct ? 1 : 0, finishedAt, id, userId, position).run();
    row = await getAttempt(db, userId, id);
  }
  const recorded = JSON.parse(row.answers)[position];
  if (recorded === undefined) return fail(409, "try-again");
  return ok({
    response: feedbackFor(row, position, recorded),
    result: row.completed_at ? { score: row.score, total: row.total } : null,
  });
}
