// Months, quarters and financial years for sales and accounts. No imports, so scripts/check-templates.mts can test it.

// Indian financial year, April to March: fyOf("2026-12-24") = 2026, i.e. FY 2026–27.
export const fyOf = (day: string) => { const [y, m] = day.split("-").map(Number); return m >= 4 ? y : y - 1; };
export const fyLabel = (fy: number) => `FY ${fy}–${String(fy + 1).slice(2)}`;
export const fyMonths = (fy: number) => Array.from({ length: 12 }, (_, i) => `${i < 9 ? fy : fy + 1}-${String(((i + 3) % 12) + 1).padStart(2, "0")}`);

// Months are IST calendar months, stored as their first day ("2026-12-01").
export const monthOf = (d = new Date()) => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 7) + "-01";
export const isMonth = (m?: string | null): m is string => !!m && /^\d{4}-\d{2}-01$/.test(m);
export function monthRange(month: string) {
  const [y, m] = month.split("-").map(Number);
  const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  return { from: `${month}T00:00:00+05:30`, to: `${next}T00:00:00+05:30`, label: new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric" }) };
}
// A report period: a month ("2026-12-01"), a financial-year quarter ("2026-Q3" = Oct–Dec 2026) or a financial year
// ("FY2026" = Apr 2026 to Mar 2027). Anything else is this month.
export type Period = { key: string; kind: "month" | "quarter" | "year"; months: string[]; label: string; from: string; to: string; prev: string };
const fyStarts = (fy: number) => fyMonths(fy).map((m) => `${m}-01`);
const short = (m: string) => new Date(`${m.slice(0, 7)}-15T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" });
export const quarterOf = (month: string) => { const fy = fyOf(month); return `${fy}-Q${Math.floor(fyStarts(fy).indexOf(month) / 3) + 1}`; };
export function periodOf(key?: string | null): Period {
  const q = key?.match(/^(\d{4})-Q([1-4])$/), y = key?.match(/^FY(\d{4})$/);
  const make = (k: string, kind: Period["kind"], months: string[], label: string, prev: string): Period => ({ key: k, kind, months, label, from: monthRange(months[0]).from, to: monthRange(months[months.length - 1]).to, prev });
  if (q) {
    const fy = Number(q[1]), i = Number(q[2]), months = fyStarts(fy).slice((i - 1) * 3, i * 3);
    return make(key!, "quarter", months, `Q${i} ${fyLabel(fy)} (${short(months[0])}–${short(months[2])})`, i === 1 ? `${fy - 1}-Q4` : `${fy}-Q${i - 1}`);
  }
  if (y) { const fy = Number(y[1]); return make(key!, "year", fyStarts(fy), fyLabel(fy), `FY${fy - 1}`); }
  const m = isMonth(key) ? key : monthOf(), [yy, mm] = m.split("-").map(Number);
  return make(m, "month", [m], monthRange(m).label, new Date(Date.UTC(yy, mm - 2, 1)).toISOString().slice(0, 10));
}
// The choices in the period picker: next month and the 11 before it, this and last financial year's quarters, and both years.
export function periodOptions(): [string, [string, string][]][] {
  const now = monthOf(), fy = fyOf(now), [y, m] = now.split("-").map(Number);
  const months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(y, m - i, 1)).toISOString().slice(0, 10));
  const quarters = [fy, fy - 1].flatMap((f) => [1, 2, 3, 4].map((i) => `${f}-Q${i}`));
  return [["Months", months.map((k) => [k, monthRange(k).label])], ["Quarters", quarters.map((k) => [k, periodOf(k).label])], ["Financial years", [fy, fy - 1].map((f) => [`FY${f}`, fyLabel(f)])]];
}

// Split `total` over `parts` months in whole `unit`s (paise of ₹1, or 1 enrolment); the later months take one more of any odd ones.
export const spread = (total: number, parts: number, unit: number) => {
  const u = Math.round(total / unit);
  return Array.from({ length: parts }, (_, i) => (Math.floor(u / parts) + (i >= parts - (u % parts) ? 1 : 0)) * unit);
};

// A date-only value ("2026-11-20") as people read it: "20 Nov 2026".
export const dayLabel = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
