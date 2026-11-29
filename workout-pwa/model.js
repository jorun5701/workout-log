"use strict";
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const names = ["월", "화", "수", "목", "금", "토", "일"];
const key = (d) =>
  [
    String(d.getFullYear()).padStart(4, "0"),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
const parse = (s) => new Date(s + "T12:00:00");
const idx = (d) => (d.getDay() + 6) % 7;
const add = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const today = () => key(new Date());
const record = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const validDate = (s) =>
  typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && key(parse(s)) === s;
function check(ok, message) {
  if (!ok) throw Error(message);
}
function fields(x, allowed, where) {
  check(
    record(x) && Object.keys(x).every((k) => allowed.includes(k)),
    where + " 필드를 확인해 주세요.",
  );
}
function exercise(x, logged, where) {
  fields(
    x,
    logged ? ["name", "optional", "done"] : ["name", "optional"],
    where,
  );
  check(
    typeof x.name === "string" && x.name.trim(),
    where + " 운동 이름이 필요합니다.",
  );
  check(
    x.optional === undefined || typeof x.optional === "boolean",
    where + " optional은 true 또는 false여야 합니다.",
  );
  if (logged)
    check(typeof x.done === "boolean", where + " done 값이 올바르지 않습니다.");
  return { ...x, optional: x.optional ?? false };
}
function validatePlan(p) {
  fields(p, ["format", "version", "days"], "계획");
  check(
    p.format === "workout-plan" && p.version === 1,
    "workout-plan 버전 1 파일을 선택해 주세요.",
  );
  check(
    Array.isArray(p.days) && p.days.length === 7,
    "월요일부터 일요일까지 7일이 필요합니다.",
  );
  return DAYS.map((day, i) => {
    const d = p.days.find((d) => d?.day === day),
      where = names[i] + "요일";
    fields(d, ["day", "title", "exercises"], where);
    check(
      typeof d.title === "string" &&
        d.title.trim() &&
        Array.isArray(d.exercises),
      where + " 제목과 운동 목록을 확인해 주세요.",
    );
    return {
      day,
      title: d.title,
      exercises: d.exercises.map((x, j) =>
        exercise(x, false, where + " " + (j + 1) + "번째"),
      ),
    };
  });
}
const planFile = (days) => ({ format: "workout-plan", version: 1, days });
const emptyDay = (i) => ({ day: DAYS[i], title: "계획 없음", exercises: [] });
function dayAt(s, k) {
  const revision = s.revisions
    .slice()
    .reverse()
    .find((r) => r.from <= k);
  const i = idx(parse(k));
  return revision ? revision.days[i] : emptyDay(i);
}
function itemsAt(s, k) {
  return s.logs[k] ?? dayAt(s, k).exercises.map((x) => ({ ...x, done: false }));
}
function changePlan(s, days, k) {
  return {
    ...s,
    revisions: [
      ...s.revisions.filter((r) => r.from !== k),
      { from: k, days },
    ].sort((a, b) => a.from.localeCompare(b.from)),
  };
}
function logsOf(logs) {
  check(record(logs), "기록 목록이 올바르지 않습니다.");
  return Object.fromEntries(
    Object.entries(logs).map(([k, a]) => {
      check(
        validDate(k) && Array.isArray(a),
        "기록 날짜나 목록이 올바르지 않습니다.",
      );
      return [k, a.map((x) => exercise(x, true, k))];
    }),
  );
}
function loadBackup(s) {
  check(record(s), "백업 파일을 확인해 주세요.");
  if ("plan" in s && !("version" in s)) {
    fields(s, ["plan", "logs"], "v0.2 백업");
    check(
      Array.isArray(s.plan) && s.plan.length === 7,
      "v0.2 계획은 7일이어야 합니다.",
    );
    const days = validatePlan(
      planFile(
        s.plan.map((a, i) => {
          check(Array.isArray(a), "요일별 계획을 확인해 주세요.");
          return {
            day: DAYS[i],
            title: names[i] + "요일 계획",
            exercises: a.map((name) => ({ name })),
          };
        }),
      ),
    );
    return {
      format: "workout-backup",
      version: 3,
      revisions: [{ from: "0001-01-01", days }],
      logs: logsOf(s.logs),
    };
  }
  fields(s, ["format", "version", "revisions", "logs"], "백업");
  check(
    s.format === "workout-backup" &&
      s.version === 3 &&
      Array.isArray(s.revisions) &&
      s.revisions.length,
    "v0.3 백업 형식이 올바르지 않습니다.",
  );
  let prev = "";
  const revisions = s.revisions.map((r) => {
    fields(r, ["from", "days"], "계획 이력");
    check(
      validDate(r.from) && r.from > prev,
      "계획 적용일 또는 순서를 확인해 주세요.",
    );
    prev = r.from;
    return { from: r.from, days: validatePlan(planFile(r.days)) };
  });
  return { ...s, revisions, logs: logsOf(s.logs) };
}
