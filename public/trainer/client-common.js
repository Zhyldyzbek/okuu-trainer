const errors = {
  "sign-in": "Ишти улантуу үчүн сайтка кайра кириңиз.",
  register: "Адегенде аты-жөнүңүздү каттаңыз.",
  restricted: "Бул маалыматты көрүүгө уруксатыңыз жок.",
  "invalid-name": "2ден 90го чейинки белгиден турган аты-жөнүңүздү жазыңыз.",
  "participant-not-found": "Катышуучу табылган жок.",
  "invalid-attempt": "Бул тест аракети табылган жок. Тестти кайра баштаңыз.",
  unavailable: "Кызмат убактылуу жеткиликсиз. Кайра аракет кылыңыз.",
};

export function safeText(value) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
  return String(value ?? "").replace(/[&<>"]/g, character => entities[character]);
}

export async function trainingRequest(path = "", input) {
  const response = await fetch(`/api/trainer${path}`, input === undefined ? { cache: "no-store" } : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(errors[data.error] || errors.unavailable);
  return data;
}

const dateFormat = new Intl.DateTimeFormat("ky-KG", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bishkek" });

export function timeLabel(stamp) {
  return Number.isFinite(stamp) ? dateFormat.format(stamp) : "—";
}
