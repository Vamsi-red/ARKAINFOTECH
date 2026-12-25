// Pure helpers for trainer attendance and trainer pay (no server imports, so the check script can run them).

export const LATE_MIN = 10; // started more than this many minutes after the start time = late
export const START_EARLY_MIN = 30; // Start class works from this many minutes before the class

export type ClassMark = "upcoming" | "cancelled" | "on_time" | "late" | "held" | "missed";
type Session = { starts_at: string; minutes: number; started_at: string | null; cancelled_at: string | null };

// What the trainer did for one class. held = attendance taken without pressing Start; missed = over, never started, no attendance.
export function classMark(s: Session, attendanceTaken: boolean, now: string): { mark: ClassMark; late: number } {
  if (s.cancelled_at) return { mark: "cancelled", late: 0 };
  if (s.started_at) {
    const late = Math.round((Date.parse(s.started_at) - Date.parse(s.starts_at)) / 60000);
    return late > LATE_MIN ? { mark: "late", late } : { mark: "on_time", late: 0 };
  }
  if (attendanceTaken) return { mark: "held", late: 0 };
  const ends = new Date(Date.parse(s.starts_at) + s.minutes * 60000).toISOString();
  return { mark: ends <= now ? "missed" : "upcoming", late: 0 };
}
export const HELD: ClassMark[] = ["on_time", "late", "held"];
export const MARK_LABEL: Record<ClassMark, [string, string]> = {
  upcoming: ["Upcoming", "bg-mist text-navy"], cancelled: ["Cancelled", "bg-slate-100 text-slate-600"], on_time: ["Started on time", "bg-emerald-50 text-emerald-700"],
  late: ["Started late", "bg-amber-50 text-amber-800"], held: ["Held (attendance taken)", "bg-emerald-50 text-emerald-700"], missed: ["Not started, no attendance", "bg-red-50 text-red-700"],
};

// Pay for held classes: minutes × hourly rate (paise), rounded to the rupee.
export const classPay = (minutes: number, ratePerHour: number) => Math.round((minutes * ratePerHour) / 60 / 100) * 100;

/* ---------- payment reconciliation ---------- */
export type StatementLine = { raw: string; date: string | null; amounts: number[] };
const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// One CSV line into cells, keeping quoted commas ("1,23,456.00").
function cells(line: string) {
  const out: string[] = [];
  let cur = "", q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (!q && (ch === "," || ch === ";" || ch === "\t")) { out.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}
// 24/12/2026, 24-12-26, 2026-12-24, 24 Dec 2026, 24-Dec-2026 → 2026-12-24
export function statementDate(text: string): string | null {
  const pad = (n: number) => String(n).padStart(2, "0"), ok = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(m)}-${pad(d)}` : null;
  let m = text.match(/\b(\d{4})-(\d{2})-(\d{2})/);
  if (m) return ok(+m[1], +m[2], +m[3]);
  m = text.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/);
  if (m) return ok(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  m = text.match(/\b(\d{1,2})[\s-]([A-Za-z]{3})[a-z]*[\s-,]+(\d{2}|\d{4})\b/);
  if (m && MON.includes(m[2].toLowerCase())) return ok(m[3].length === 2 ? 2000 + +m[3] : +m[3], MON.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  return null;
}
// A bank statement or a Razorpay settlement report (CSV) into lines with their date and the amounts in them (paise).
export function parseStatement(text: string): StatementLine[] {
  return text.split(/\r?\n/).map((raw) => raw.trim()).filter((raw) => /\d/.test(raw)).slice(0, 5000).map((raw) => {
    const amounts = cells(raw).map((c) => c.replace(/^(₹|rs\.?|inr)\s*/i, "").replace(/\s*(cr|dr)$/i, ""))
      .filter((c) => /^\d{1,3}(,\d{2,3})*(\.\d{1,2})?$|^\d+(\.\d{1,2})?$/.test(c) && c.replaceAll(",", "").length <= 10 && !/^\d{9,}$/.test(c))
      .map((c) => Math.round(Number(c.replaceAll(",", "")) * 100)).filter((p) => p > 0);
    return { raw: raw.slice(0, 500), date: statementDate(raw), amounts };
  });
}
export type Payable = { id: string; amount: number; day: string; refs: string[] };
// Match lines to payments: first by a reference that appears in the line (Razorpay payment id, UTR), then by the exact amount on
// a date within 3 days when only one payment fits. Each line and each payment is used once.
export function matchStatement(lines: StatementLine[], pays: Payable[]) {
  const used = new Set<string>(), out: { paymentId: string; line: StatementLine }[] = [], left: StatementLine[] = [];
  const near = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) <= 3 * 864e5;
  const pending: StatementLine[] = [];
  for (const l of lines) {
    const low = l.raw.toLowerCase();
    const p = pays.find((x) => !used.has(x.id) && x.refs.some((r) => (r.match(/[a-z0-9_]{6,}/gi) ?? []).some((t) => low.includes(t.toLowerCase()))));
    if (p) { used.add(p.id); out.push({ paymentId: p.id, line: l }); } else pending.push(l);
  }
  for (const l of pending) {
    const fits = l.date ? pays.filter((x) => !used.has(x.id) && l.amounts.includes(x.amount) && near(x.day, l.date!)) : [];
    if (fits.length === 1) { used.add(fits[0].id); out.push({ paymentId: fits[0].id, line: l }); } else left.push(l);
  }
  return { matched: out, unmatched: left };
}
