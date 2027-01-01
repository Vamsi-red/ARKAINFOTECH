// Pure helpers for the student learning pages (no server or browser imports).

export const LESSON_KEY = /^(s-)?[0-9a-f-]{36}$/;

// 222 → "3:42", 3723 → "1:02:03"
export function clock(s: number) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(sec).padStart(2, "0")}`;
}

// 7800 → "2h 10m", 600 → "10m", 20 → "0m"
export function hm(s: number) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}h${m ? ` ${m}m` : ""}` : `${m}m`;
}

const prevDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 86400e3).toISOString().slice(0, 10);

// Days (YYYY-MM-DD) with any learning → the streak running up to today (a day not yet done today doesn't break it) and the best one.
export function streaks(days: string[], today: string) {
  const set = new Set(days);
  let current = 0, d = set.has(today) ? today : prevDay(today);
  while (set.has(d)) { current++; d = prevDay(d); }
  let best = 0, run = 0, last = "";
  for (const day of [...set].sort()) { run = last && prevDay(day) === last ? run + 1 : 1; best = Math.max(best, run); last = day; }
  return { current, best };
}

// The last n days ending today, oldest first.
export function lastDays(today: string, n: number) {
  const out = [today];
  while (out.length < n) out.unshift(prevDay(out[0]));
  return out;
}

// Lessons in order, grouped by module in the order modules first appear.
export function byModule<T extends { module: string | null }>(lessons: T[]) {
  const groups: { name: string; lessons: T[] }[] = [];
  for (const l of lessons) {
    const name = l.module || "Lessons";
    (groups.find((g) => g.name === name) ?? (groups[groups.length] = { name, lessons: [] })).lessons.push(l);
  }
  return groups;
}

// Assignment statuses as students and trainers see them (no submission = "Not started").
export const WORK_STATUS: Record<string, { label: string; cls: string }> = {
  submitted: { label: "Submitted", cls: "bg-amber-50 text-amber-800" },
  reviewing: { label: "Under review", cls: "bg-sky-50 text-navy" },
  changes: { label: "Needs improvement", cls: "bg-red-50 text-red-700" },
  approved: { label: "Approved", cls: "bg-emerald-50 text-emerald-700" },
};

// Course access: no end date = lifetime; otherwise open up to and including the end date (India time).
export const accessOpen = (until: string | null | undefined, today: string) => !until || until >= today;

// An uploaded file's path must sit in the uploader's own folder (storage policies check the same on upload).
export const ownPath = (path: string, folder: string) => path.startsWith(`${folder}/`) && !path.includes("..") && path.length <= 300;

// Badges: earned from what a student has done, nothing stored. Each has a goal, so the next one shows how close they are.
export type BadgeStats = { lessons: number; bestStreak: number; notes: number; approved: number; testsPassed: number; perfect: number; completed: number; hours: number };
const BADGES: { mark: string; name: string; how: string; goal: (s: BadgeStats) => [number, number] }[] = [
  { mark: "1", name: "First lesson", how: "Watch your first lesson", goal: (s) => [s.lessons, 1] },
  { mark: "10", name: "10 lessons", how: "Watch 10 lessons", goal: (s) => [s.lessons, 10] },
  { mark: "50", name: "50 lessons", how: "Watch 50 lessons", goal: (s) => [s.lessons, 50] },
  { mark: "7d", name: "7-day streak", how: "Learn 7 days in a row", goal: (s) => [s.bestStreak, 7] },
  { mark: "30d", name: "30-day streak", how: "Learn 30 days in a row", goal: (s) => [s.bestStreak, 30] },
  { mark: "10h", name: "10 hours", how: "Spend 10 hours on lessons", goal: (s) => [s.hours, 10] },
  { mark: "N", name: "Note taker", how: "Write 10 notes", goal: (s) => [s.notes, 10] },
  { mark: "✓", name: "Work approved", how: "Get an assignment approved", goal: (s) => [s.approved, 1] },
  { mark: "P", name: "Test passed", how: "Pass a test", goal: (s) => [s.testsPassed, 1] },
  { mark: "100", name: "Full marks", how: "Score 100% on a test", goal: (s) => [s.perfect, 1] },
  { mark: "G", name: "Graduate", how: "Complete a course and get its certificate", goal: (s) => [s.completed, 1] },
];
export function badges(s: BadgeStats) {
  const all = BADGES.map(({ goal, ...b }) => { const [have, need] = goal(s); return { ...b, have: Math.min(Math.floor(have), need), need, got: have >= need }; });
  const next = all.filter((b) => !b.got).sort((a, b) => b.have / b.need - a.have / a.need)[0] ?? null; // the closest one still to earn
  return { all, earned: all.filter((b) => b.got).length, next };
}

// Leaderboard points: 10 a lesson watched, 10 a class attended, 50 an approved assignment, each test's percentage, and the
// coding practice points (10, 20 or 30 a problem solved, worked out by the caller).
export const points = (lessons: number, approved: number, testPercents: number[], attended = 0, practice = 0) => lessons * 10 + attended * 10 + approved * 50 + Math.round(testPercents.reduce((a, p) => a + p, 0)) + practice;

// Dates as YYYY-MM-DD (India days). addDays("2026-12-30", 3) = "2027-01-02".
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

// Flashcards (Leitner): "Got it" moves a card up a box and it comes back after 1, 2, 4, 8 or 16 days; "Again" sends it
// back to box 1, due today (it comes round again after the other due cards).
const GAPS = [1, 2, 4, 8, 16];
export function leitner(box: number | null, gotIt: boolean, today: string) {
  const next = gotIt ? Math.min(5, (box ?? 0) + 1) : 1;
  return { box: next, due_on: gotIt ? addDays(today, GAPS[next - 1]) : today };
}

// Learning plan: lessons a week to finish the rest by the target date (at least 1 a week while any are left),
// or, with no target, when they'd finish at `pace` lessons a week.
export function planPace(left: number, today: string, target: string | null, pace = 3) {
  if (left <= 0) return { perWeek: 0, weeks: 0, finish: today };
  if (target && target > today) {
    const weeks = Math.max(1, Math.ceil((Date.parse(target) - Date.parse(today)) / (7 * 864e5)));
    return { perWeek: Math.ceil(left / weeks), weeks, finish: target };
  }
  const weeks = Math.ceil(left / pace);
  return { perWeek: Math.min(pace, left), weeks, finish: addDays(today, weeks * 7) };
}

// A month as weeks of days (Monday first), with days of the next/previous month as null. month = "2027-01".
export function monthGrid(month: string) {
  const first = `${month}-01`, start = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7; // Mon = 0
  const days = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(start).fill(null), ...Array.from({ length: days }, (_, i) => addDays(first, i))];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}
export const shiftMonth = (month: string, n: number) => { const d = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };

// Skill check: right and total per skill, from the questions (with their answers) and the student's picks.
export function skillScores(questions: { id: string; skill: string; answer: number }[], picks: Record<string, number>) {
  const scores: Record<string, [number, number]> = {};
  let right = 0;
  for (const q of questions) {
    const s = (scores[q.skill] ??= [0, 0]), ok = picks[q.id] === q.answer;
    s[1]++; if (ok) { s[0]++; right++; }
  }
  return { scores, right, total: questions.length };
}
export const pctOf = (s: [number, number] | undefined) => (s && s[1] ? Math.round((s[0] / s[1]) * 100) : null);
// Every lesson of the course watched (and there is at least one): opens the final skill check.
export const lessonsWatchedAll = (keys: string[], seen: string[]) => keys.length > 0 && keys.every((k) => seen.includes(k));

// Subtitles: a .vtt file as it is, or an .srt file turned into one (WebVTT has a header and a dot before the
// milliseconds). null when there are no cue timings at all.
export function toVtt(text: string) {
  const t = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  if (!t.includes("-->")) return null;
  return `${/^WEBVTT/.test(t) ? t : `WEBVTT\n\n${t.replace(/(\d+:\d{2}:\d{2}),(\d{3})/g, "$1.$2")}`}\n`;
}

// A class is "on" from 15 minutes before it starts until 15 minutes after it ends (Join is highlighted, the chat is open).
export const classOn = (s: { starts_at: string; minutes: number; cancelled_at: string | null }, t: number) =>
  !s.cancelled_at && Date.parse(s.starts_at) - 15 * 6e4 <= t && t <= Date.parse(s.starts_at) + (s.minutes + 15) * 6e4;

// Students can rate a class for this many days after it starts.
export const RATE_CLASS_DAYS = 14;

// How far a student has really watched a video: what the player says, but never faster than about 2.5x real time since
// the last report (speeds up to 2x are fine), so a skipped-to end doesn't count. Seconds; `cur` = what we had.
export const reached = (cur: { furthest: number; at: string } | null, claimed: number, now = Date.now()) => {
  const had = cur?.furthest ?? 0, c = Math.max(0, Math.min(86400, Math.floor(Number(claimed)) || 0));
  const since = cur ? Math.max(0, (now - Date.parse(cur.at)) / 1000) : 0;
  return Math.max(had, Math.min(c, Math.floor(had + since * 2.5 + 15)));
};
