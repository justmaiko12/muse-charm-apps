/*
 * Example Tasks — a starter Muse Charm app built on charm-kit.
 *
 * Shows today's tasks on the Charm: overdue first (red), then today's
 * timed tasks by time, then untimed, then future ones. Tap a row to
 * check it off; the Done view lets you un-check. Two large rows per
 * page, with prev/next paging, page dots and swipe.
 *
 * DATA: everything goes through the small adapter at the bottom of
 * this file (loadTasks / completeTaskRemote / createTaskRemote).
 * The UI above it never talks to the network directly, so plugging in
 * your own data source means rewriting only the adapter.
 *
 * Out of the box the adapter returns SAMPLE data: clearly-labeled
 * sample tasks ("Sample —" prefix, SAMPLE badge on screen) so the
 * layout can be tried instantly. Check-offs and adds are local-only
 * until you wire the adapter to a real source.
 */
"use strict";

const PAGE_SIZE = 2; // two large rows per page — no tiny text, ever

/* ============================== STATE =============================== */

let tasks = []; // {id, title, dueAt, scheduledFor, isAllDay, done}
let page = 0;

/* ============================ SAMPLE DATA =========================== */
/* Generated relative to "now" so the ordering demo always looks
   right. Every title is prefixed "Sample —" and the app shows a
   SAMPLE badge while these are on screen. */

function sampleTasks() {
  const now = Date.now();
  const H = 3600e3, D = 24 * H;
  const at = (t) => new Date(t).toISOString();
  return [
    { id: "sample-1", title: "Sample — Plan the week",    scheduledFor: at(now - 2 * H), dueAt: null,          isAllDay: false, done: false },
    { id: "sample-2", title: "Sample — Water the plants", scheduledFor: null,            dueAt: at(now - D),   isAllDay: true,  done: false },
    { id: "sample-3", title: "Sample — Team call",        scheduledFor: at(now + 1 * H), dueAt: null,          isAllDay: false, done: false },
    { id: "sample-4", title: "Sample — Studio session",   scheduledFor: at(now + 3 * H), dueAt: null,          isAllDay: false, done: false },
    { id: "sample-5", title: "Sample — Reply to Sam",     scheduledFor: null,            dueAt: null,          isAllDay: true,  done: false },
    { id: "sample-6", title: "Sample — Book flights",     scheduledFor: null,            dueAt: at(now + D),   isAllDay: true,  done: false },
    { id: "sample-7", title: "Sample — Morning run",      scheduledFor: at(now - 5 * H), dueAt: null,          isAllDay: false, done: true }
  ];
}

/* ============================ ORDERING ============================== */
/* overdue -> today's timed (by time) -> untimed -> future */

function effTime(t) { return t.scheduledFor || t.dueAt || null; }

function bucketOf(t, now) {
  const eff = effTime(t);
  if (eff && new Date(eff).getTime() < now) return 0;               // overdue
  if (eff) {
    const d = new Date(eff);
    const today = new Date(now);
    const sameDay = d.getFullYear() === today.getFullYear() &&
                    d.getMonth() === today.getMonth() &&
                    d.getDate() === today.getDate();
    if (sameDay) return t.scheduledFor ? 1 : 2;                     // today
    return 3;                                                       // future
  }
  return 2;                                                         // untimed
}

function orderedOpen() {
  const now = Date.now();
  return tasks.filter((t) => !t.done).slice().sort((a, b) => {
    const ba = bucketOf(a, now), bb = bucketOf(b, now);
    if (ba !== bb) return ba - bb;
    const ea = effTime(a), eb = effTime(b);
    if (ea && eb) return new Date(ea) - new Date(eb);
    return 0;
  });
}

function leftTodayCount() {
  const now = Date.now();
  return tasks.filter((t) => !t.done && bucketOf(t, now) <= 2).length;
}

/* ============================ RENDERING ============================= */

const $ = (id) => document.getElementById(id);
const dateFmt = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" });
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });

function dateLine(t, now) {
  const eff = effTime(t);
  const overdue = eff && new Date(eff).getTime() < now;
  let when;
  if (!eff) when = "No time set";
  else if (t.scheduledFor && !t.isAllDay) when = dayFmt.format(new Date(eff)) + " · " + timeFmt.format(new Date(eff));
  else when = dayFmt.format(new Date(eff)) + (t.isAllDay ? " · All day" : "");
  return (overdue ? "Overdue · " : "") + when;
}

function taskRow(t, now) {
  const row = document.createElement("button");
  row.className = "task-row" + (t.done ? " done" : "") + (bucketOf(t, now) === 0 && !t.done ? " overdue" : "");
  const check = document.createElement("span");
  check.className = "check";
  check.textContent = t.done ? "✓" : "";
  const text = document.createElement("span");
  text.className = "task-text";
  const title = document.createElement("div");
  title.className = "t-title";
  title.textContent = t.title;
  const date = document.createElement("div");
  date.className = "t-label task-date";
  date.textContent = dateLine(t, now);
  text.appendChild(title);
  text.appendChild(date);
  row.appendChild(check);
  row.appendChild(text);
  row.addEventListener("click", () => toggleTask(t));
  return row;
}

function render() {
  const now = Date.now();
  $("dateLine").textContent = dateFmt.format(new Date(now));

  const open = orderedOpen();
  const pages = Math.max(1, Math.ceil(open.length / PAGE_SIZE));
  if (page > pages - 1) page = pages - 1;
  if (page < 0) page = 0;

  $("leftCount").textContent = String(leftTodayCount());
  const doneCount = tasks.filter((t) => t.done).length;
  $("progressLine").textContent = doneCount + " of " + tasks.length + " done";
  $("progressFill").style.width = (tasks.length ? (doneCount / tasks.length) * 100 : 0) + "%";

  const list = $("taskList");
  list.innerHTML = "";
  if (!open.length) {
    const note = document.createElement("div");
    note.className = "t-body empty-note";
    note.textContent = "Nothing left — all caught up.";
    list.appendChild(note);
  }
  open.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE)
      .forEach((t) => list.appendChild(taskRow(t, now)));

  const dots = $("pageDots");
  dots.innerHTML = "";
  for (let i = 0; i < pages; i++) {
    const d = document.createElement("span");
    d.className = "page-dot" + (i === page ? " on" : "");
    dots.appendChild(d);
  }
  $("prevBtn").disabled = page === 0;
  $("nextBtn").disabled = page >= pages - 1;

  const doneList = $("doneList");
  doneList.innerHTML = "";
  const doneTasks = tasks.filter((t) => t.done);
  if (!doneTasks.length) {
    const note = document.createElement("div");
    note.className = "t-body empty-note";
    note.textContent = "Nothing checked off yet.";
    doneList.appendChild(note);
  }
  doneTasks.forEach((t) => doneList.appendChild(taskRow(t, now)));

  if (window.CharmKit) window.CharmKit.check();
}

/* ============================= ACTIONS ============================== */

async function toggleTask(t) {
  t.done = !t.done;
  render();
  if (t.done) {
    try { await completeTaskRemote(t); } catch (e) { console.warn("complete failed", e); }
  }
}

async function addTask(title, timeStr) {
  let scheduledFor = null;
  if (timeStr) {
    const parts = timeStr.split(":");
    const d = new Date();
    d.setHours(parseInt(parts[0], 10), parseInt(parts[1], 10), 0, 0);
    scheduledFor = d.toISOString();
  }
  const t = {
    id: "local-" + Date.now(),
    title: title,
    dueAt: null,
    scheduledFor: scheduledFor,
    isAllDay: !scheduledFor,
    done: false
  };
  tasks.push(t);
  page = 0;
  render();
  try {
    const created = await createTaskRemote(t);
    if (created && created.id) t.id = created.id;
  } catch (e) { console.warn("create failed", e); }
}

/* ========================= DATA ADAPTER ============================= */
/* The only code that knows where tasks come from. Out of the box it
   serves the SAMPLE data above and keeps every change local. To plug
   in your own source, replace these three functions — nothing else
   needs to change. Sketch for a JSON API:

     async function loadTasks() {
       const res = await fetch("https://example.com/api/tasks");
       const raw = await res.json();
       tasks = raw.map((t) => ({ id: t.id, title: t.title,
         dueAt: t.due_at || null, scheduledFor: t.scheduled_for || null,
         isAllDay: !!t.is_all_day, done: !!t.done }));
       render();
     }

   Keep real credentials out of this file and out of the repo: load
   them from your host environment, never commit them. */

async function loadTasks() {
  tasks = sampleTasks();
  render();
}

async function completeTaskRemote(t) {
  /* Sample mode: local only. Your version would POST the check-off. */
}

async function createTaskRemote(t) {
  /* Sample mode: local only. Your version would POST the new task
     and return the created record (with its real id). */
  return null;
}

/* ============================== WIRING ============================== */

$("prevBtn").addEventListener("click", () => { page--; render(); });
$("nextBtn").addEventListener("click", () => { page++; render(); });
$("refreshBtn").addEventListener("click", () => {
  loadTasks().catch((e) => console.warn("refresh failed", e));
});
$("doneBtn").addEventListener("click", () => {
  $("view-main").style.display = "none";
  $("view-done").style.display = "flex";
  render();
});
$("backBtn").addEventListener("click", () => {
  $("view-done").style.display = "none";
  $("view-main").style.display = "flex";
  render();
});
$("quickAdd").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const title = $("qaTitle").value.trim();
  if (!title) return;
  addTask(title, $("qaTime").value || null);
  $("qaTitle").value = "";
  $("qaTime").value = "";
});

/* touch swipe paging */
let touchX = null;
document.querySelector(".charm-clip").addEventListener("touchstart", (e) => {
  touchX = e.changedTouches[0].clientX;
}, { passive: true });
document.querySelector(".charm-clip").addEventListener("touchend", (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  if (dx < -40) page++;
  if (dx > 40) page--;
  touchX = null;
  render();
}, { passive: true });

loadTasks().catch((e) => console.warn("load failed", e));
