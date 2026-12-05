"use strict";
const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const STORAGE = "workout-v3";
let page = "home",
  selected = today(),
  month = new Date(),
  mode = "month",
  editDay = 0;
let state,
  raw,
  preset,
  pending,
  blocked = false;
const weekAt = (k) => {
  const r = state.revisions
    .slice()
    .reverse()
    .find((r) => r.from <= k);
  return r ? r.days : DAYS.map((_, i) => emptyDay(i));
};
function report(e) {
  alert(e.message || "작업을 완료할 수 없습니다.");
}
async function locked(fn) {
  return navigator.locks ? navigator.locks.request(STORAGE, fn) : fn();
}
async function commit(next) {
  const expected = raw;
  try {
    await locked(() => {
      check(
        !blocked && localStorage.getItem(STORAGE) === expected,
        "기록이 변경되었습니다. 화면을 다시 확인해 주세요.",
      );
      const value = JSON.stringify(next);
      localStorage.setItem(STORAGE, value);
      raw = value;
      state = next;
      pending = null;
    });
  } catch (e) {
    report(e);
  }
  render();
}
function toggle(k, i, done) {
  const entries = itemsAt(state, k).map((x, j) =>
    j === i ? { ...x, done } : x,
  );
  return commit({ ...state, logs: { ...state.logs, [k]: entries } });
}
function selectDay(k) {
  selected = k;
  render();
}
function shiftWeek(n) {
  selectDay(key(add(parse(selected), n)));
}
function move(n) {
  month = new Date(
    month.getFullYear() + (mode === "year" ? n : 0),
    month.getMonth() + (mode === "month" ? n : 0),
    1,
  );
  selectDay(key(month));
}
function label(x) {
  return esc(x.name) + (x.optional ? " <small>선택</small>" : "");
}
function home() {
  const start = add(parse(selected), -idx(parse(selected)));
  const days = DAYS.map((_, i) => key(add(start, i)));
  const required = days
    .flatMap((k) => itemsAt(state, k))
    .filter((x) => !x.optional);
  const n = required.filter((x) => x.done).length;
  const percent = required.length ? Math.round((n / required.length) * 100) : 0;
  const a = itemsAt(state, selected);
  const title = state.logs[selected]
    ? "수행 기록"
    : dayAt(state, selected).title;
  return `<section><small>주간 달성률 · ${days[0]} — ${days[6]}</small><div class="accent">${percent}%</div><progress max="100" value="${percent}"></progress><p>필수 운동 ${n} / ${required.length}개 완료</p></section>
    <div class="row"><button onclick="shiftWeek(-7)">‹</button><button onclick="selectDay(today())">오늘</button><button onclick="shiftWeek(7)">›</button></div>
    <section class="grid">${days.map((k, i) => `<button class="${selected === k ? "active" : ""}" onclick="selectDay('${k}')">${names[i]}<small>${parse(k).getDate()}일</small></button>`).join("")}</section>
    <section><h2>${selected} · ${names[idx(parse(selected))]}요일</h2><p>${esc(title)}</p>${a.map((x, i) => `<label><input type="checkbox" ${x.done ? "checked" : ""} onchange="toggle('${selected}',${i},this.checked)"><span style="${x.done ? "text-decoration:line-through;color:#b9ee72" : ""}">${label(x)}</span></label>`).join("") || "<p>예정된 운동이 없습니다.</p>"}</section>`;
}
function historyView() {
  let y = month.getFullYear(),
    m = month.getMonth(),
    first = new Date(y, m, 1),
    len = new Date(y, m + 1, 0).getDate();
  let entries = Object.entries(state.logs).filter(
    ([k, a]) =>
      k.startsWith(
        mode === "year" ? String(y) : `${y}-${String(m + 1).padStart(2, "0")}`,
      ) && a.some((x) => x.done),
  );
  return `<div class="row"><button class="${mode === "month" ? "active" : ""}" onclick="mode='month';render()">월별</button><button class="${mode === "year" ? "active" : ""}" onclick="mode='year';render()">연도별</button></div><section><div class="row"><button onclick="move(-1)">‹</button><h2>${y}년 ${mode === "month" ? m + 1 + "월" : ""}</h2><button onclick="move(1)">›</button></div><p>운동한 날 ${entries.length}일 · 완료 ${entries.reduce((n, [k, a]) => n + a.filter((x) => x.done).length, 0)}개</p>${
    mode === "month"
      ? `<div class="grid">${names.map((n) => `<small>${n}</small>`).join("")}${"<span></span>".repeat(idx(first))}${Array.from(
          { length: len },
          (_, i) => {
            let k = key(new Date(y, m, i + 1)),
              n = (state.logs[k] || []).filter((x) => x.done).length;
            return `<button class="${n ? "done" : ""} ${selected === k ? "active" : ""}" onclick="selectDay('${k}')">${i + 1}<small>${n ? n + "개" : "·"}</small></button>`;
          },
        ).join("")}</div>`
      : `<div class="grid" style="grid-template-columns:repeat(3,1fr)">${Array.from({ length: 12 }, (_, i) => `<button onclick="month=new Date(${y},${i},1);mode='month';render()">${i + 1}월<small>${entries.filter(([k]) => parse(k).getMonth() === i).length}일</small></button>`).join("")}</div>`
  }</section>${
    mode === "month"
      ? `<section><h2>${selected} 기록</h2>${
          (state.logs[selected] || [])
            .filter((x) => x.done)
            .map((x) => `<p>✓ ${esc(x.name)}</p>`)
            .join("") || "<p>완료한 운동 기록이 없습니다.</p>"
        }</section>`
      : ""
  }<section><h2>계획·기록 백업</h2><div class="actions"><button onclick="backup()">JSON 내보내기</button><button onclick="$('restore').click()">백업 복원</button></div><input hidden type="file" id="restore" accept=".json,application/json" onchange="readFile(this,true)"></section>`;
}
function planView() {
  const day = weekAt(today())[editDay];
  return `<p>변경한 계획은 오늘부터 적용됩니다. 이미 기록한 날짜는 당시 목록을 유지합니다.</p>
    <div class="grid">${names.map((n, i) => `<button class="${editDay === i ? "active" : ""}" onclick="editDay=${i};render()">${n}</button>`).join("")}</div>
    <section><h2>${names[editDay]}요일 · ${esc(day.title)}</h2>${day.exercises.map((x, i) => `<div class="plan-item"><span style="flex:1">${label(x)}</span><button onclick="editItem(${i})">삭제</button></div>`).join("")}
    <form onsubmit="event.preventDefault();editItem()"><div class="row"><input id="newItem" type="text" required placeholder="운동 이름"><button>추가</button></div><label><input type="checkbox" id="optional">선택 운동</label></form></section>
    <section><h2>주간 계획 가져오기</h2><textarea id="json" aria-label="운동 계획 JSON" placeholder="상담에서 받은 계획 JSON을 붙여 넣으세요"></textarea>
    <div class="actions"><button onclick="previewText()">미리보기</button><button onclick="$('importFile').click()">JSON 파일 열기</button><button onclick="stage(preset)">v0.3 주간안 보기</button></div>
    <input hidden id="importFile" type="file" accept=".json,application/json" onchange="readFile(this,false)"></section>`;
}
// Mobile browsers can redirect a near-miss tap to the nearest button.
$('main').addEventListener('touchend', event => {
  const row = event.target.closest('.plan-item');
  if (!row || !event.cancelable) return;
  const button = row.querySelector('button');
  const {clientX, clientY} = event.changedTouches[0];
  if (!button.contains(document.elementFromPoint(clientX, clientY))) {
    event.preventDefault();
  }
}, {passive: false});
function editItem(i) {
  const days = structuredClone(weekAt(today()));
  const a = days[editDay].exercises;
  if (i === undefined) {
    const name = $("newItem").value.trim();
    if (!name) return;
    a.push({ name, optional: $("optional").checked });
  } else a.splice(i, 1);
  commit(changePlan(state, days, today()));
}
function stage(data, restore = false) {
  const date = today();
  pending = {
    restore,
    date,
    raw,
    data: restore ? loadBackup(data) : validatePlan(data),
  };
  render();
}
function previewText() {
  try {
    stage(JSON.parse($("json").value));
  } catch (e) {
    report(e);
  }
}
async function readFile(input, restore) {
  const file = input.files[0];
  if (!file) return;
  try {
    stage(JSON.parse(await file.text()), restore);
  } catch (e) {
    report(e);
  }
  input.value = "";
}
function dayList(d) {
  return `<b>${esc(d.title)}</b><ul>${d.exercises.map((x) => `<li>${label(x)}</li>`).join("") || "<li>예정 운동 없음</li>"}</ul>`;
}
function preview() {
  let body;
  if (pending.restore) {
    const b = pending.data;
    body = `<p>현재 계획 이력 ${state.revisions.length}개와 기록 ${Object.keys(state.logs).length}일을 백업의 계획 이력 ${b.revisions.length}개와 기록 ${Object.keys(b.logs).length}일로 교체합니다.</p><button onclick="backup()">현재 데이터 백업</button>`;
  } else {
    const old = weekAt(pending.date);
    body =
      `<p>${pending.date}부터 적용합니다. 기록이 있는 날짜는 기존 목록을 유지합니다.</p>` +
      pending.data
        .map((d, i) => {
          const changed = JSON.stringify(d) !== JSON.stringify(old[i]);
          return `<details ${changed ? "open" : ""}><summary>${names[i]}요일 · ${changed ? "변경" : "동일"}</summary><p>현재 계획</p>${dayList(old[i])}<p>가져올 계획</p>${dayList(d)}</details>`;
        })
        .join("");
  }
  return `<section><h2>${pending.restore ? "백업 복원 확인" : "요일별 변경 확인"}</h2>${body}<div class="actions"><button onclick="cancelPreview()">취소</button><button class="active" onclick="applyPreview()">${pending.restore ? "복원 확정" : "계획 적용"}</button></div></section>`;
}
function cancelPreview() {
  pending = null;
  render();
}
function applyPreview() {
  if (pending.date !== today() || pending.raw !== raw) {
    cancelPreview();
    alert("날짜나 데이터가 변경되었습니다. 다시 확인해 주세요.");
    return;
  }
  commit(
    pending.restore
      ? pending.data
      : changePlan(state, pending.data, pending.date),
  );
}
function backup() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(state, null, 2)], { type: "application/json" }),
  );
  a.download = "workout-backup-" + today() + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function render() {
  if (!state || blocked) return;
  $("main").innerHTML = pending
    ? preview()
    : page === "home"
      ? home()
      : page === "history"
        ? historyView()
        : planView();
  document.querySelectorAll("nav button").forEach((b, i) => {
    b.disabled = !!pending;
    b.classList.toggle("active", ["home", "history", "plan"][i] === page);
  });
}
async function start() {
  try {
    const response = await fetch("./weekly-plan.json");
    check(response.ok, "주간 계획을 열 수 없습니다.");
    preset = await response.json();
    const days = validatePlan(preset);
    await locked(() => {
      raw = localStorage.getItem(STORAGE);
      if (raw !== null) state = loadBackup(JSON.parse(raw));
      else {
        const old = localStorage.getItem("workout-v2");
        state =
          old === null
            ? {
                format: "workout-backup",
                version: 3,
                revisions: [{ from: today(), days }],
                logs: {},
              }
            : loadBackup(JSON.parse(old));
        const value = JSON.stringify(state);
        localStorage.setItem(STORAGE, value);
        raw = value;
      }
    });
    render();
  } catch (e) {
    blocked = true;
    $("main").textContent =
      "앱을 열 수 없습니다. 기존 데이터는 보존됩니다. " + e.message;
  }
}
window.addEventListener("storage", (e) => {
  if (e.key === STORAGE || e.key === null) location.reload();
});
if ("serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js", { updateViaCache: "none" })
    .then((reg) => {
      const update = () => reg.update().catch(console.warn);
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) update();
      });
      update();
    })
    .catch(console.warn);
}
start();
