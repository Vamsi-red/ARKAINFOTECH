import "server-only";
import { createAdminClient } from "./supabase/admin";
import { todayIST } from "./enquiry-query";

export const LEAVE_KINDS = { casual: "Casual leave", sick: "Sick leave", earned: "Earned leave", unpaid: "Unpaid leave", wfh: "Work from home" } as const;
export type LeaveKind = keyof typeof LEAVE_KINDS;
export const LIMITED = ["casual", "sick", "earned"] as const; // kinds with a yearly allowance
export const LEAVE_STATUS: Record<string, [string, string]> = { manager: ["Waiting for manager", "created"], hr: ["Waiting for HR", "interested"], approved: ["Approved", "active"], rejected: ["Rejected", "failed"], cancelled: ["Cancelled", "closed"] };
export const OPEN = ["manager", "hr"] as const;
export const STAFF_ROLES = ["admin", "manager", "counsellor", "trainer", "hr", "accounts", "placement", "operations"] as const;
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Company-wide leave allowances per calendar year, office hours (late = after start + grace, early = out before end) and weekly off days.
// probation: months after joining (0 = no alert); reportReminder: nudge people who miss a daily report; notice: usual notice period in days;
// office: where office check-ins must happen (null = anywhere)
export type Office = { lat: number; lng: number; radius: number };
export type HrSettings = { casual: number; sick: number; earned: number; start: string; end: string; grace: number; weekOff: number[]; probation: number; reportReminder: boolean; notice: number; office: Office | null };
export const DEFAULT_HR: HrSettings = { casual: 12, sick: 6, earned: 12, start: "10:00", end: "19:00", grace: 15, weekOff: [0], probation: 6, reportReminder: false, notice: 30, office: null };

// Requests to HR, and the labels for hiring and reviews
export const REQUEST_KINDS = { correction: "Fix my attendance", letter: "A letter (experience, salary, address proof…)", id_card: "ID card", asset: "Laptop, SIM or other asset", other: "Something else" } as const;
export type RequestKind = keyof typeof REQUEST_KINDS;
export const REQUEST_STATUS: Record<string, [string, string]> = { open: ["Waiting for HR", "interested"], done: ["Done", "active"], rejected: ["Turned down", "failed"] };
export const STAGES = { applied: "Applied", screening: "Screening", interview: "Interview", selected: "Selected", offered: "Offered", joined: "Joined", rejected: "Rejected", withdrawn: "Withdrew" } as const;
export type Stage = keyof typeof STAGES;
export const OPEN_STAGES: Stage[] = ["applied", "screening", "interview", "selected", "offered"];
export const STAGE_TONE: Record<string, string> = { applied: "bg-slate-100 text-slate-700", screening: "bg-sky-50 text-sky-800", interview: "bg-violet-50 text-violet-800", selected: "bg-teal-50 text-teal-800",
  offered: "bg-amber-50 text-amber-800", joined: "bg-emerald-50 text-emerald-700", rejected: "bg-red-50 text-red-700", withdrawn: "bg-slate-100 text-slate-500" };
export const SOURCES = { website: "Website", referral: "Referral", linkedin: "LinkedIn", job_portal: "Job portal", walk_in: "Walk-in", other: "Other" } as const;
export const MODES = { in_person: "In person", phone: "Phone", video: "Video call" } as const;
export const RESULTS: Record<string, [string, string]> = { pending: ["Feedback due", "created"], pass: ["Pass", "active"], hold: ["On hold", "interested"], fail: ["Not a fit", "failed"] };
export const RATINGS = ["", "1 · Needs to improve a lot", "2 · Below expectations", "3 · Meets expectations", "4 · Exceeds expectations", "5 · Outstanding"];
export const EXIT_RATINGS = ["", "1 · Very poor", "2 · Poor", "3 · Okay", "4 · Good", "5 · Excellent"];
export const PLAN_STATUS: Record<string, [string, string]> = { open: ["In progress", "interested"], passed: ["Completed", "active"], extended: ["Extended", "created"], closed: ["Closed", "closed"] };
export async function hrSettings(): Promise<HrSettings> {
  const { data } = await createAdminClient().from("admin_settings").select("value").eq("key", "hr").maybeSingle();
  const v = (data?.value ?? {}) as Partial<HrSettings>;
  const n = (x: unknown, d: number) => (typeof x === "number" && x >= 0 && x <= 365 ? x : d);
  return {
    casual: n(v.casual, DEFAULT_HR.casual), sick: n(v.sick, DEFAULT_HR.sick), earned: n(v.earned, DEFAULT_HR.earned),
    start: typeof v.start === "string" && /^\d{2}:\d{2}$/.test(v.start) ? v.start : DEFAULT_HR.start, grace: n(v.grace, DEFAULT_HR.grace),
    end: typeof v.end === "string" && /^\d{2}:\d{2}$/.test(v.end) ? v.end : DEFAULT_HR.end,
    weekOff: Array.isArray(v.weekOff) ? v.weekOff.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : DEFAULT_HR.weekOff,
    probation: Math.min(24, n(v.probation, DEFAULT_HR.probation)), reportReminder: v.reportReminder === true, notice: Math.min(180, n(v.notice, DEFAULT_HR.notice)),
    office: v.office && Math.abs(v.office.lat) <= 90 && Math.abs(v.office.lng) <= 180 && v.office.radius > 0 ? v.office : null,
  };
}

// Metres between two points on the earth (haversine)
export function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (x: number) => (x * Math.PI) / 180, dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * 6371e3 * Math.asin(Math.sqrt(h)));
}
export const distance = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);

// IST clock helpers. Days are "YYYY-MM-DD" strings in IST.
const IST = 5.5 * 3600e3;
export const istClock = (ts: string) => new Date(Date.parse(ts) + IST).toISOString().slice(11, 16); // "HH:MM"
export const istTime = (ts: string | null) => (ts ? new Date(ts).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "-");
export const istStamp = (day: string, hhmm: string) => new Date(Date.parse(`${day}T${hhmm}:00Z`) - IST).toISOString(); // IST wall time → UTC
export const isLate = (checkIn: string, s: HrSettings) => {
  const [h, m] = istClock(checkIn).split(":").map(Number), [sh, sm] = s.start.split(":").map(Number);
  return h * 60 + m > sh * 60 + sm + s.grace;
};
export const isEarly = (checkOut: string | null, s: HrSettings) => !!checkOut && istClock(checkOut) < s.end;
// Hours worked: check-in to check-out (or now, while still in) less the breaks
export const workedHours = (r: { check_in: string | null; check_out: string | null; break_minutes?: number | null }) => {
  const h = hoursBetween(r.check_in, r.check_out);
  return h == null ? null : Math.max(0, h - (r.break_minutes ?? 0) / 60);
};
// Worked (less breaks) under half the office day: a half day. Callers skip days with half-day leave.
export const isHalfDay = (r: { check_in: string | null; check_out: string | null; break_minutes?: number | null }, s: HrSettings) => {
  const h = workedHours(r), m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  return h != null && h < (m(s.end) - m(s.start)) / 120;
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
export type MonthRow = { id: string; name: string; code: string; dept: string; joined: string | null; present: number; late: number; early: number; half: number; wfh: number; leave: number; unpaid: number; absent: number };
export async function attendanceMonth(month: string): Promise<MonthRow[]> {
  const db = createAdminClient();
  const from = `${month}-01`, to = monthEnd(month);
  const today = todayIST();
  const [s, hols, { data: staff }, { data: rows }, { data: leaves }, { data: depts }] = await Promise.all([
    hrSettings(), holidaySet(from, to),
    db.from("profiles").select("id, full_name, email, employee_code, department_id, joined_on, created_at").in("role", [...STAFF_ROLES]).neq("role", "admin").eq("is_demo", false).order("full_name"),
    db.from("staff_attendance").select("user_id, day, check_in, check_out, wfh, break_minutes").gte("day", from).lte("day", to),
    db.from("leave_requests").select("user_id, from_day, to_day, half_day, kind").eq("status", "approved").neq("kind", "wfh").lte("from_day", to).gte("to_day", from),
    db.from("departments").select("id, name"),
  ]);
  const work = workingDays(from, to, hols, s.weekOff);
  return (staff ?? []).map((p) => {
    const mine = (rows ?? []).filter((r) => r.user_id === p.id && r.check_in);
    const present = new Set(mine.map((r) => r.day));
    const leaveDays = new Map<string, number>(), unpaid = new Map<string, number>();
    for (const l of (leaves ?? []).filter((x) => x.user_id === p.id)) for (const d of work) if (d >= l.from_day && d <= l.to_day) (l.kind === "unpaid" ? unpaid : leaveDays).set(d, l.half_day ? 0.5 : 1);
    for (const [d, n] of unpaid) leaveDays.set(d, n);
    const start = (p.joined_on ?? p.created_at.slice(0, 10)) > from ? (p.joined_on ?? p.created_at.slice(0, 10)) : from;
    return {
      id: p.id, name: p.full_name || p.email || "-", code: p.employee_code ?? "", dept: depts?.find((d) => d.id === p.department_id)?.name ?? "", joined: p.joined_on,
      present: present.size, late: mine.filter((r) => isLate(r.check_in!, s)).length, early: mine.filter((r) => isEarly(r.check_out, s) && !leaveDays.has(r.day)).length, half: mine.filter((r) => isHalfDay(r, s) && !leaveDays.has(r.day)).length, wfh: mine.filter((r) => r.wfh).length,
      leave: [...leaveDays.values()].reduce((a, x) => a + x, 0), unpaid: [...unpaid.values()].reduce((a, x) => a + x, 0), absent: work.filter((d) => d >= start && d < today && !present.has(d) && !leaveDays.has(d)).length,
    };
  });
}

// Company assets on the register, and the steps HR ticks off for each new joiner.
export const ASSET_KINDS = { laptop: "Laptop", phone: "Phone", sim: "SIM card", id_card: "ID card", other: "Other" } as const;
export type AssetKind = keyof typeof ASSET_KINDS;
export const JOINING_STEPS = {
  offer: "Offer letter signed", documents: "ID, address and education documents collected", bank: "Bank account and PAN added",
  salary: "Salary set up", equipment: "Laptop and other equipment handed over", accounts: "Email and app accounts set up",
  policies: "Policies read and confirmed", intro: "Introduced to the team and their manager",
} as const;
