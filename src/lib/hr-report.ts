import "server-only";
import { createAdminClient } from "./supabase/admin";
import { allRows } from "./accounts";
import { attendanceMonth, addDays, STAFF_ROLES } from "./hr";
import { todayIST } from "./enquiry-query";
import { periodStats } from "./sales-team";

// Employee performance for one month, one row per team member (not admins): work details, attendance, tasks, reviews,
// improvement plans, recognition and, for salespeople, collected against target. Read with the service key: callers check
// the person is HR or an admin first.
export async function peopleReport(month: string) {
  const db = createAdminClient(), today = todayIST(), from90 = addDays(today, -90), from365 = addDays(today, -365);
  const [{ data: staff }, { data: depts }, att, tasks, { data: reviews }, { data: plans }, { data: kudos }, sales] = await Promise.all([
    db.from("profiles").select("id, full_name, email, employee_code, designation, department_id, employment_status, employment_type, joined_on, role").in("role", [...STAFF_ROLES]).neq("role", "admin").eq("is_demo", false).order("full_name"),
    db.from("departments").select("id, name"),
    attendanceMonth(month),
    allRows((a, b) => db.from("tasks").select("assignee_id, status, done_at, due_on").or(`status.neq.done,done_at.gte.${from90}`).order("id").range(a, b)),
    db.from("reviews").select("user_id, period, manager_rating, manager_at, status").eq("status", "done").order("manager_at", { ascending: false }),
    db.from("improvement_plans").select("user_id, status").in("status", ["open", "extended"]),
    db.from("recognitions").select("user_id").gte("created_at", from365),
    periodStats([`${month}-01`]),
  ]);
  return (staff ?? []).map((p) => {
    const a = att.find((x) => x.id === p.id), rv = (reviews ?? []).filter((r) => r.user_id === p.id), s = p.role === "counsellor" ? sales.find((x) => x.id === p.id) : undefined;
    const rated = rv.map((r) => r.manager_rating).filter((x): x is number => x != null);
    return {
      id: p.id, name: p.full_name || p.email || "-", code: p.employee_code ?? "", designation: p.designation ?? "", dept: depts?.find((d) => d.id === p.department_id)?.name ?? "",
      status: p.employment_status ?? "active", type: p.employment_type ?? "", joined: p.joined_on,
      present: a?.present ?? 0, late: a?.late ?? 0, absent: a?.absent ?? 0, leave: a?.leave ?? 0,
      done90: tasks.filter((t) => t.assignee_id === p.id && t.status === "done").length, overdue: tasks.filter((t) => t.assignee_id === p.id && t.status !== "done" && t.due_on && t.due_on < today).length,
      lastReview: rv[0] ? { period: rv[0].period, rating: rv[0].manager_rating } : null, avgRating: rated.length ? rated.reduce((x, y) => x + y, 0) / rated.length : null, reviews: rated.length,
      plan: (plans ?? []).some((x) => x.user_id === p.id), kudos: (kudos ?? []).filter((k) => k.user_id === p.id).length,
      sales: s ? { collected: s.collected, target: s.targetRevenue, enrols: s.enrols } : null,
    };
  });
}
export type PersonRow = Awaited<ReturnType<typeof peopleReport>>[number];
