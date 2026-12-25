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
const BADGES: { icon: string; name: string; how: string; goal: (s: BadgeStats) => [number, number] }[] = [
  { icon: "🎬", name: "First lesson", how: "Watch your first lesson", goal: (s) => [s.lessons, 1] },
  { icon: "📚", name: "10 lessons", how: "Watch 10 lessons", goal: (s) => [s.lessons, 10] },
  { icon: "🏅", name: "50 lessons", how: "Watch 50 lessons", goal: (s) => [s.lessons, 50] },
  { icon: "🔥", name: "7-day streak", how: "Learn 7 days in a row", goal: (s) => [s.bestStreak, 7] },
  { icon: "⚡", name: "30-day streak", how: "Learn 30 days in a row", goal: (s) => [s.bestStreak, 30] },
  { icon: "⏱️", name: "10 hours", how: "Spend 10 hours on lessons", goal: (s) => [s.hours, 10] },
  { icon: "📝", name: "Note taker", how: "Write 10 notes", goal: (s) => [s.notes, 10] },
  { icon: "✅", name: "Work approved", how: "Get an assignment approved", goal: (s) => [s.approved, 1] },
  { icon: "🎯", name: "Test passed", how: "Pass a test", goal: (s) => [s.testsPassed, 1] },
  { icon: "💯", name: "Full marks", how: "Score 100% on a test", goal: (s) => [s.perfect, 1] },
  { icon: "🎓", name: "Graduate", how: "Complete a course and get its certificate", goal: (s) => [s.completed, 1] },
];
export function badges(s: BadgeStats) {
  const all = BADGES.map(({ goal, ...b }) => { const [have, need] = goal(s); return { ...b, have: Math.min(Math.floor(have), need), need, got: have >= need }; });
  const next = all.filter((b) => !b.got).sort((a, b) => b.have / b.need - a.have / a.need)[0] ?? null; // the closest one still to earn
  return { all, earned: all.filter((b) => b.got).length, next };
}

// Leaderboard points in a batch: 10 per lesson watched, 50 per approved assignment, and the score % of each test (best attempt).
export const points = (lessons: number, approved: number, testPercents: number[]) => lessons * 10 + approved * 50 + Math.round(testPercents.reduce((a, p) => a + p, 0));
