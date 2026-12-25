import "server-only";
import { createAdminClient } from "./supabase/admin";
import { allRows, EXPENSE_STATUS, PAY_METHODS } from "./accounts";
import { STAFF_ROLES } from "./hr";
import { EMPLOYMENT_STATUS, EMPLOYMENT_TYPES } from "./org";
import { leadNo, stageLabel } from "./stages";
import { TASK_STATUS } from "./work";
import type { Row, Spec } from "./report-builder";

const IST = 330 * 60_000;
const dayOf = (ts: string | null) => (ts ? new Date(Date.parse(ts) + IST).toISOString().slice(0, 10) : null);
const timeOf = (ts: string | null) => (ts ? new Date(Date.parse(ts) + IST).toISOString().slice(11, 16) : null);
const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
const ROLE: Record<string, string> = { admin: "Admin", manager: "Content", counsellor: "Sales", trainer: "Trainer", hr: "HR", accounts: "Accounts", placement: "Placements", operations: "Operations" };
const label = (m: Record<string, string>, k: string | null) => (k ? m[k] ?? cap(k) : null);
const cap = (k: string | null) => (k ? k[0].toUpperCase() + k.slice(1).replace(/_/g, " ") : null); // "payment_pending" → "Payment pending"

// Rows for the report builder, flattened to the field keys in report-builder.ts. Admins only (the caller checks), so the service key reads them.
// ponytail: everything in range is loaded and grouped in memory; move the grouping into SQL if a source passes ~50k rows.
export async function loadRows(s: Spec): Promise<Row[]> {
  const db = createAdminClient();
  const { data: staff } = await db.from("profiles").select("id, full_name, email, role, is_demo, designation, employment_type, employment_status, joined_on, departments!profiles_department_id_fkey(name)").in("role", [...STAFF_ROLES]);
  const who = (id: string | null) => { const p = (staff ?? []).find((x) => x.id === id); return p ? p.full_name || p.email : null; };
  const dept = (id: string | null) => (staff ?? []).find((x) => x.id === id)?.departments?.name ?? null;
  const ts = { from: s.from ? `${s.from}T00:00:00+05:30` : null, to: s.to ? `${nextDay(s.to)}T00:00:00+05:30` : null };
  // a date range on a timestamp column (IST days) or a date column
  const range = <Q extends { gte: (c: string, v: string) => Q; lt: (c: string, v: string) => Q; lte: (c: string, v: string) => Q }>(q: Q, col: string, isDate = false) => {
    let r = q;
    if (s.from) r = r.gte(col, isDate ? s.from : ts.from!);
    if (s.to) r = isDate ? r.lte(col, s.to) : r.lt(col, ts.to!);
    return r;
  };

  if (s.source === "leads") {
    const rows = await allRows((a, b) => range(db.from("enquiries").select("lead_no, name, phone, course_label, source, status, owner_id, priority, college, lost_reason, expected_amount, created_at, courses(title)"), "created_at").order("created_at").range(a, b));
    return rows.map((r) => ({ day: dayOf(r.created_at), month: dayOf(r.created_at)!.slice(0, 7), lead_no: leadNo(r.lead_no), name: r.name, phone: r.phone, course: r.courses?.title ?? r.course_label,
      source: r.source, status: stageLabel(r.status, r.owner_id), owner: who(r.owner_id) ?? "Unassigned", priority: cap(r.priority), college: r.college, lost_reason: r.lost_reason, expected: r.expected_amount }));
  }
  if (s.source === "enrolments") {
    const rows = await allRows((a, b) => range(db.from("enrolments").select("created_at, status, source, completed_at, profiles!enrolments_student_id_fkey(full_name, email), courses(title), batches(name)"), "created_at").order("created_at").range(a, b));
    return rows.map((r) => ({ day: dayOf(r.created_at), month: dayOf(r.created_at)!.slice(0, 7), student: r.profiles?.full_name || r.profiles?.email || null, course: r.courses?.title ?? null,
      batch: r.batches?.name ?? "No batch yet", status: cap(r.status), source: cap(r.source), completed: r.completed_at ? "Yes" : "No" }));
  }
  if (s.source === "payments") {
    const rows = await allRows((a, b) => range(db.from("payments").select("created_at, paid_at, receipt_no, amount, gst_amount, method, provider, status, profiles!payments_student_id_fkey(full_name, email), courses(title)"), "created_at").order("created_at").range(a, b));
    return rows.map((r) => { const d = dayOf(r.paid_at ?? r.created_at); return { day: d, month: d!.slice(0, 7), receipt: r.receipt_no ? `ARKA-${r.receipt_no}` : null,
      student: r.profiles?.full_name || r.profiles?.email || null, course: r.courses?.title ?? null, method: label(PAY_METHODS, r.method) ?? (r.provider === "razorpay" ? "Online (Razorpay)" : null), status: cap(r.status), amount: r.amount, gst: r.gst_amount ?? 0 }; });
  }
  if (s.source === "expenses") {
    const rows = await allRows((a, b) => range(db.from("expenses").select("spent_on, category, payee, description, status, paid_via, amount, gst_amount, vendors(name)"), "spent_on", true).order("spent_on").range(a, b));
    return rows.map((r) => ({ day: r.spent_on, month: r.spent_on.slice(0, 7), category: r.category, payee: r.payee, vendor: r.vendors?.name ?? null, description: r.description,
      status: EXPENSE_STATUS[r.status]?.[0] ?? r.status, paid_via: label(PAY_METHODS, r.paid_via), amount: r.amount, gst: r.gst_amount ?? 0 }));
  }
  if (s.source === "attendance") {
    const rows = await allRows((a, b) => range(db.from("staff_attendance").select("user_id, day, check_in, check_out, wfh, break_minutes").not("check_in", "is", null), "day", true).order("day").range(a, b));
    return rows.map((r) => ({ day: r.day, month: r.day.slice(0, 7), person: who(r.user_id), department: dept(r.user_id), place: r.wfh ? "Home" : "Office", check_in: timeOf(r.check_in), check_out: timeOf(r.check_out),
      hours: r.check_in && r.check_out ? Math.round(Math.max(0, (Date.parse(r.check_out) - Date.parse(r.check_in)) / 3600e3 - (r.break_minutes ?? 0) / 60) * 10) / 10 : null }));
  }
  if (s.source === "tasks") {
    const rows = await allRows((a, b) => range(db.from("tasks").select("title, assignee_id, created_by, status, priority, due_on, done_at, created_at, projects(name)"), "created_at").order("created_at").range(a, b));
    return rows.map((r) => ({ day: dayOf(r.created_at), month: dayOf(r.created_at)!.slice(0, 7), title: r.title, assignee: who(r.assignee_id), created_by: who(r.created_by), project: r.projects?.name ?? null,
      status: label(TASK_STATUS, r.status), priority: cap(r.priority), due: r.due_on, done: dayOf(r.done_at) }));
  }
  // team: everyone on the team now; the dates pick who joined in that range
  return (staff ?? []).filter((p) => !p.is_demo && (!s.from || (p.joined_on && p.joined_on >= s.from)) && (!s.to || (p.joined_on && p.joined_on <= s.to))).map((p) => ({
    name: p.full_name, email: p.email, role: ROLE[p.role] ?? p.role, department: p.departments?.name ?? null, designation: p.designation,
    type: label(EMPLOYMENT_TYPES, p.employment_type), status: label(EMPLOYMENT_STATUS, p.employment_status), day: p.joined_on, month: p.joined_on?.slice(0, 7) ?? null }));
}
