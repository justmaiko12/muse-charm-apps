/*
 * Flow State Tasks — a Muse Charm app built on charm-kit.
 *
 * Shows today's Flow State tasks on the Charm: overdue first (red),
 * then today's timed tasks by time, then untimed, then future ones.
 * Tap a row to check it off; the Done view lets you un-check.
 * Two large rows per page, with prev/next paging and page dots.
 *
 * DATA: everything goes through the small adapter at the bottom of
 * this file (loadTasks / completeTaskRemote / createTaskRemote).
 * The UI above it never talks to the network directly, so swapping in
 * a different data source means rewriting only the adapter.
 *
 * Two modes:
 *   - API mode: set FLOWSTATE_API_KEY below to your own Flow State API
 *     key. Tasks load from GET {FLOWSTATE_BASE_URL}/tasks?status=open,
 *     check-offs POST to /tasks/{id}/complete, adds POST to /tasks.
 *   - DEMO mode (no key): clearly-labeled sample tasks so anyone can
 *     try the layout instantly. Check-offs and adds are local-only.
 *
 * The hosted Muse version of this app syncs through Muse's own
 * actions instead of a pasted key — that is why this key step exists
 * for people running the repo copy. Never commit a real key.
 */
"use strict";

/* ============================== CONFIG ============================== */

const CONFIG = {
  FLOWSTATE_BASE_URL: "https://flowstate.shluv.com/api/external",
  FLOWSTATE_API_KEY: "" // <-- paste your own Flow State API key here
};

const DEMO_MODE = !CONFIG.FLOWSTATE_API_KEY;
const PAGE_SIZE = 2; // two large rows per page — no tiny text, ever

/* ============================== STATE =============================== */

let tasks = []; // {id, title, dueAt, scheduledFor, isAllDay, done, seenVersion}
let page = 0;

/* ============================ DEMO DATA ============================= */
/* Sample tasks, generated relative to "now" so the ordering demo
   always looks right. Every title is prefixed "Sample —" and the app
   shows a DEMO badge while these are on screen. */

function demoTasks() {
  const now = Date.now();
  const H = 3600e3, D = 24 * H;
  const at = (t) => new Date(t).toISOString();
  return [
    { id: "demo-1", title: "Sample — Plan the week",        scheduledFor: at(now - 2 * H),     dueAt: null, isAllDay: false, done: false },
    { id: "demo-2", title: "Sample — Water the plants",     scheduledFor: null,                dueAt: at(now - D), isAllDay: true, done: false },
    { id: "demo-3", title: "Sample — Team call",            scheduledFor: at(now + 1 * H),     dueAt: null, isAllDay: false, done: false },
    { id: "demo-4", title: "Sample — Studio session",       scheduledFor: at(now + 3 * H),     dueAt: null, isAllDay: false, done: false },
    { id: "demo-5", title: "Sample — Reply to Sam",         scheduledFor: null,                dueAt: null, isAllDay: true, done: false },
    { id: "demo-6", title: "Sample — Book flights",         scheduledFor: null,                dueAt: at(now + D), isAllDay: true, done: false },
    { id: "demo-7", title: "Sample — Morning run",          scheduledFor: at(now - 5 * H),     dueAt: null, isAllDay: false, done: true }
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
  $("demoBadge").hidden = !DEMO_MODE;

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
  if (!DEMO_MODE && t.done) {
    // Flow State completion is one-way through this adapter; un-checking
    // is local and lasts until the next refresh.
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
  if (!DEMO_MODE) {
    try {
      const created = await createTaskRemote(t);
      if (created && created.id) t.id = created.id;
    } catch (e) { console.warn("create failed", e); }
  }
}

/* ====================== FLOW STATE ADAPTER ========================== */
/* The only code that talks to Flow State. To use another data source,
   replace these three functions and the CONFIG block — nothing else
   needs to change. */

function fsHeaders() {
  return {
    "Content-Type": "application/json",
    "Authorization": "Bearer " + CONFIG.FLOWSTATE_API_KEY
  };
}

async function loadTasks() {
  if (DEMO_MODE) { tasks = demoTasks(); render(); return; }
  const res = await fetch(CONFIG.FLOWSTATE_BASE_URL + "/tasks?status=open&limit=100", {
    headers: fsHeaders()
  });
  if (!res.ok) throw new Error("Flow State load failed: " + res.status);
  const data = await res.json();
  const raw = data.tasks || (data.response && data.response.tasks) || [];
  tasks = raw.map((t) => ({
    id: t.id,
    title: t.title,
    dueAt: t.due_at || null,
    scheduledFor: t.scheduled_for || null,
    isAllDay: !!t.is_all_day,
    done: false,
    seenVersion: t.seen_version || null
  }));
  render();
}

async function completeTaskRemote(t) {
  const res = await fetch(CONFIG.FLOWSTATE_BASE_URL + "/tasks/" + t.id + "/complete", {
    method: "POST",
    headers: Object.assign(fsHeaders(), {
      "Idempotency-Key": (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : "charm-" + Date.now()
    }),
    body: JSON.stringify({ seen_version: t.seenVersion })
  });
  if (!res.ok) throw new Error("Flow State complete failed: " + res.status);
}

async function createTaskRemote(t) {
  const body = { title: t.title };
  if (t.scheduledFor) body.start = t.scheduledFor;
  const res = await fetch(CONFIG.FLOWSTATE_BASE_URL + "/tasks", {
    method: "POST",
    headers: Object.assign(fsHeaders(), {
      "Idempotency-Key": (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : "charm-" + Date.now()
    }),
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error("Flow State create failed: " + res.status);
  const data = await res.json();
  return data.task || data.response || null;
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

$("view-done").style.display = "none";
loadTasks().catch((e) => {
  console.warn("initial load failed, falling back to demo data", e);
  tasks = demoTasks();
  render();
});
