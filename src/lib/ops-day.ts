import "server-only";
import { createAdminClient } from "./supabase/admin";
import { allRows } from "./accounts";
import { holidaySet, hrSettings, STAFF_ROLES, weekday } from "./hr";

const nowHM = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(11, 16); // IST
export type TeamRow = { id: string; name: string; role: string; designation: string | null; dept: string | null; status: "in" | "wfh" | "leave" | "out"; checkIn: string | null; report: boolean; blockers: string | null; open: number; overdue: number };

// Today for everyone on the team (admins left out, as in HR): in, working from home, on leave or not in yet; today's daily
// report and its blockers; open and overdue tasks. For Operations, read with the service key after its guard.
export async function teamToday(today: string) {
  const db = createAdminClient();
  const [s, hols, { data: staff }, { data: att }, { data: leave }, { data: reps }, tasks, { data: depts }] = await Promise.all([
    hrSettings(), holidaySet(today, today),
    db.from("profiles").select("id, full_name, email, role, designation, department_id").in("role", [...STAFF_ROLES]).neq("role", "admin").eq("is_demo", false).order("full_name"),
    db.from("staff_attendance").select("user_id, check_in, wfh").eq("day", today),
    db.from("leave_requests").select("user_id, kind").eq("status", "approved").lte("from_day", today).gte("to_day", today),
    db.from("daily_reports").select("user_id, blockers").eq("day", today),
    allRows((a, b) => db.from("tasks").select("assignee_id, due_on").neq("status", "done").order("id").range(a, b)),
    db.from("departments").select("id, name, head_id").order("sort_order"),
  ]);
  const rows: TeamRow[] = (staff ?? []).map((p) => {
    const a = (att ?? []).find((x) => x.user_id === p.id), l = (leave ?? []).find((x) => x.user_id === p.id), r = (reps ?? []).find((x) => x.user_id === p.id);
    const mine = tasks.filter((t) => t.assignee_id === p.id);
    return { id: p.id, name: p.full_name || p.email || "-", role: p.role, designation: p.designation, dept: p.department_id,
      status: a?.check_in ? (a.wfh ? "wfh" : "in") : l ? (l.kind === "wfh" ? "wfh" : "leave") : "out", checkIn: a?.check_in ?? null,
      report: !!r, blockers: r?.blockers?.trim() || null, open: mine.length, overdue: mine.filter((t) => t.due_on && t.due_on < today).length };
  });
  const working = !s.weekOff.includes(weekday(today)) && !hols.has(today);
  return { rows, depts: depts ?? [], working, started: working && nowHM() >= s.start };
}
export const STATUS_LABEL = { in: "In", wfh: "Working from home", leave: "On leave", out: "Not in yet" } as const;
