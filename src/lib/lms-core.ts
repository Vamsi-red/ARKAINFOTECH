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
