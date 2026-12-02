import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "vm";

const sandbox = { window: {}, console, URL };
vm.runInNewContext(
  `${readFileSync(new URL("../js/lib.js", import.meta.url), "utf8")}\n${readFileSync(new URL("../data/course.js", import.meta.url), "utf8")}`,
  sandbox,
);
const { TrainerLib: lib } = sandbox.window;
const course = sandbox.window.COURSE;

test("course content is valid Kyrgyz training material", () => {
  assert.equal(lib.validateCourse(course).length, 0);
  const text = JSON.stringify(course);
  assert.match(text, /ө/);
  assert.match(text, /ү/);
  assert.match(text, /ң/);
  assert.equal(lib.flatLectures(course).length, 13);
  assert.equal(course.author.name, "Бектурганов Жылдызбек Муканбетович");
});

test("a broken quiz answer is reported in Kyrgyz", () => {
  const broken = structuredClone(course);
  broken.modules[0].lectures[0].quiz[0].answer = 9;
  const errors = lib.validateCourse(broken);
  assert.ok(errors.length > 0);
  assert.match(errors.join(" "), /жообу туура эмес/);
});

test("progress stays on this browser and keeps the best score", () => {
  const memory = new Map();
  const storage = {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, String(value)),
  };
  const state = lib.emptyState();
  const key = "dolboor/maksat";
  lib.recordQuiz(state, key, 1, 3);
  lib.recordQuiz(state, key, 3, 3);
  lib.recordQuiz(state, key, 2, 3);
  assert.equal(state.quizzes[key].best, 3);
  assert.equal(state.quizzes[key].last, 2);
  assert.equal(lib.isPassing(2, 3), true);
  assert.equal(lib.isPassing(1, 3), false);
  assert.equal(lib.passingMark(3), 2);
  state.name = "  Айгул  ";
  state.opened[key] = 10;
  assert.equal(lib.saveState(state, storage), true);
  const loaded = lib.loadState(storage);
  assert.equal(loaded.name, "Айгул");
  assert.equal(loaded.quizzes[key].best, 3);
  const summary = lib.summarize(course, loaded);
  assert.equal(summary.lectureCount, 13);
  assert.equal(summary.mastered, 1);
  assert.equal(summary.next.lecture.id === "maksat", false);
});

test("handout hides answers and the key shows them", () => {
  const lecture = course.modules[0].lectures[0];
  const handout = lib.handoutText(course.modules[0], lecture);
  const key = lib.answerKeyText(course.modules[0], lecture);
  assert.match(handout, new RegExp(lecture.title));
  assert.equal(handout.includes(lecture.quiz[0].feedback), false);
  assert.match(key, new RegExp(lecture.quiz[0].choices[lecture.quiz[0].answer]));
  assert.equal(lib.safeUrl("javascript:alert(1)"), "");
  assert.equal(lib.safeUrl(lecture.materials.find((item) => item.type === "link")?.href || "https://whc.unesco.org/en/list/1230/").startsWith("https://"), true);
});

test("unsafe quiz state is ignored", () => {
  const state = lib.normalizeState({
    name: "x".repeat(200),
    theme: "blue",
    opened: { bad: 1, "dolboor/maksat": 5, __proto__: { polluted: true } },
    quizzes: { "dolboor/maksat": { best: 8, total: 3, last: 1, at: 1 } },
  });
  assert.equal(state.name.length, 80);
  assert.equal(state.theme, "");
  assert.equal(state.opened["dolboor/maksat"], 5);
  assert.equal(state.quizzes["dolboor/maksat"], undefined);
  assert.equal(state.polluted, undefined);
});
