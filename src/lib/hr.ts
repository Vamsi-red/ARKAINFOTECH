import "server-only";
import { createAdminClient } from "./supabase/admin";
import { todayIST } from "./enquiry-query";

export const LEAVE_KINDS = { casual: "Casual leave", sick: "Sick leave", earned: "Earned leave", unpaid: "Unpaid leave", wfh: "Work from home" } as const;
export type LeaveKind = keyof typeof LEAVE_KINDS;
export const LIMITED = ["casual", "sick", "earned"] as const; // kinds with a yearly allowance
export const LEAVE_STATUS: Record<string, [string, string]> = { manager: ["Waiting for manager", "created"], hr: ["Waiting for HR", "interested"], approved: ["Approved", "active"], rejected: ["Rejected", "failed"], cancelled: ["Cancelled", "closed"] };
export const OPEN = ["manager", "hr"] as const;
export const STAFF_ROLES = ["admin", "manager", "counsellor", "trainer", "hr", "accounts"] as const;
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Company-wide leave allowances per calendar year, office start time (late = after start + grace) and weekly off days.
// probation: months after joining (0 = no alert); reportReminder: nudge people who miss a daily report
export type HrSettings = { casual: number; sick: number; earned: number; start: string; grace: number; weekOff: number[]; probation: number; reportReminder: boolean };
export const DEFAULT_HR: HrSettings = { casual: 12, sick: 6, earned: 12, start: "10:00", grace: 15, weekOff: [0], probation: 6, reportReminder: false };
export async function hrSettings(): Promise<HrSettings> {
  const { data } = await createAdminClient().from("admin_settings").select("value").eq("key", "hr").maybeSingle();
  const v = (data?.value ?? {}) as Partial<HrSettings>;
  const n = (x: unknown, d: number) => (typeof x === "number" && x >= 0 && x <= 365 ? x : d);
  return {
    casual: n(v.casual, DEFAULT_HR.casual), sick: n(v.sick, DEFAULT_HR.sick), earned: n(v.earned, DEFAULT_HR.earned),
    start: typeof v.start === "string" && /^\d{2}:\d{2}$/.test(v.start) ? v.start : DEFAULT_HR.start, grace: n(v.grace, DEFAULT_HR.grace),
    weekOff: Array.isArray(v.weekOff) ? v.weekOff.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : DEFAULT_HR.weekOff,
    probation: Math.min(24, n(v.probation, DEFAULT_HR.probation)), reportReminder: v.reportReminder === true,
  };
}

// IST clock helpers. Days are "YYYY-MM-DD" strings in IST.
const IST = 5.5 * 3600e3;
export const istClock = (ts: string) => new Date(Date.parse(ts) + IST).toISOString().slice(11, 16); // "HH:MM"
export const istTime = (ts: string | null) => (ts ? new Date(ts).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "-");
export const istStamp = (day: string, hhmm: string) => new Date(Date.parse(`${day}T${hhmm}:00Z`) - IST).toISOString(); // IST wall time → UTC
export const isLate = (checkIn: string, s: HrSettings) => {
  const [h, m] = istClock(checkIn).split(":").map(Number), [sh, sm] = s.start.split(":").map(Number);
  return h * 60 + m > sh * 60 + sm + s.grace;
};
export const hoursBetween = (a: string | null, b: string | null) => (a && b ? (Date.parse(b) - Date.parse(a)) / 36e5 : null);
export const fmtHours = (h: number | null) => (h == null ? "-" : `${Math.floor(h)}h ${String(Math.round((h % 1) * 60)).padStart(2, "0")}m`);
// joined_on plus the probation months from HR settings
export const probationEnd = (joined: string, months: number) => { const d = new Date(`${joined}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + months); return d.toISOString().slice(0, 10); };
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
export const monthEnd = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10); // "YYYY-MM" → last day
export const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
export const niceDay =(day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

// Working days from..to (inclusive): not a weekly off day, not a holiday.
export function workingDays(from: string, to: string, holidays: Set<string>, weekOff: number[]): string[] {
  const out: string[] = [];
  for (let d = from, n = 0; d <= to && n < 400; d = addDays(d, 1), n++) if (!weekOff.includes(weekday(d)) && !holidays.has(d)) out.push(d);
  return out;
}
export async function holidaySet(from: string, to: string) {
  const { data } = await createAdminClient().from("holidays").select("day").gte("day", from).lte("day", to);
  return new Set((data ?? []).map((h) => h.day));
}

// Leave left this year per limited kind: allowance − approved − waiting (both counted so no one over-books).
export type Balance = { kind: (typeof LIMITED)[number]; allowed: number; used: number; pending: number; left: number };
export async function balances(userId: string, year = todayIST().slice(0, 4)): Promise<Balance[]> {
  const [s, { data }] = await Promise.all([hrSettings(),
    createAdminClient().from("leave_requests").select("kind, days, status").eq("user_id", userId).in("status", ["approved", ...OPEN]).gte("from_day", `${year}-01-01`).lte("from_day", `${year}-12-31`)]);
  return LIMITED.map((kind) => {
    const mine = (data ?? []).filter((r) => r.kind === kind);
    const used = mine.filter((r) => r.status === "approved").reduce((a, r) => a + Number(r.days), 0);
    const pending = mine.filter((r) => r.status !== "approved").reduce((a, r) => a + Number(r.days), 0);
    return { kind, allowed: s[kind], used, pending, left: Math.max(0, s[kind] - used - pending) };
  });
}

// Monthly attendance per person: days present, late, from home, on leave and absent (absent counts working days before today
// on which they neither checked in nor had approved leave, from the later of the month start and their joining date).
export type MonthRow = { id: string; name: string; code: string; dept: string; present: number; late: number; wfh: number; leave: number; absent: number };
export async function attendanceMonth(month: string): Promise<MonthRow[]> {
  const db = createAdminClient();
  const from = `${month}-01`, to = monthEnd(month);
  const today = todayIST();
  const [s, hols, { data: staff }, { data: rows }, { data: leaves }, { data: depts }] = await Promise.all([
    hrSettings(), holidaySet(from, to),
    db.from("profiles").select("id, full_name, email, employee_code, department_id, joined_on, created_at").in("role", [...STAFF_ROLES]).neq("role", "admin").eq("is_demo", false).order("full_name"),
    db.from("staff_attendance").select("user_id, day, check_in, wfh").gte("day", from).lte("day", to),
    db.from("leave_requests").select("user_id, from_day, to_day, half_day, kind").eq("status", "approved").neq("kind", "wfh").lte("from_day", to).gte("to_day", from),
    db.from("departments").select("id, name"),
  ]);
  const work = workingDays(from, to, hols, s.weekOff);
  return (staff ?? []).map((p) => {
    const mine = (rows ?? []).filter((r) => r.user_id === p.id && r.check_in);
    const present = new Set(mine.map((r) => r.day));
    const leaveDays = new Map<string, number>();
    for (const l of (leaves ?? []).filter((x) => x.user_id === p.id)) for (const d of work) if (d >= l.from_day && d <= l.to_day) leaveDays.set(d, l.half_day ? 0.5 : 1);
    const start = (p.joined_on ?? p.created_at.slice(0, 10)) > from ? (p.joined_on ?? p.created_at.slice(0, 10)) : from;
    return {
      id: p.id, name: p.full_name || p.email || "-", code: p.employee_code ?? "", dept: depts?.find((d) => d.id === p.department_id)?.name ?? "",
      present: present.size, late: mine.filter((r) => isLate(r.check_in!, s)).length, wfh: mine.filter((r) => r.wfh).length,
      leave: [...leaveDays.values()].reduce((a, x) => a + x, 0), absent: work.filter((d) => d >= start && d < today && !present.has(d) && !leaveDays.has(d)).length,
    };
  });
}
