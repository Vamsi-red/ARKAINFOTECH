import { Fragment } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { allRows, monthLabel } from "@/lib/accounts";
import { attendanceMonth, monthEnd } from "@/lib/hr";
import { todayIST } from "@/lib/enquiry-query";

// Where each department's own numbers live.
const MORE: Record<string, [string, string]> = {
  Sales: ["/admin/reports?tab=sales", "Sales report"], Marketing: ["/admin/reports?tab=sales#sources", "Lead sources"], Academics: ["/admin/reports?tab=academics", "Academic report"],
  Finance: ["/admin/reports?tab=revenue", "Revenue report"], HR: ["/hr", "HR"], Operations: ["/admin/work?tab=team", "Team day view"], Content: ["/admin/content", "Website content"], Placements: ["/placement-cell", "Placements"],
};
const shift = (m: string, n: number) => { const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1)); return d.toISOString().slice(0, 7); };

// One month per department: its people's attendance and leave (from HR), tasks done, tasks overdue now and daily reports sent.
// Also on Operations → Departments: there `base` is that page and names open the department page instead of admin pages.
export default async function Departments({ sb, month, base = "/admin/reports?tab=departments", ops = false }: { sb: SupabaseClient<Database>; month?: string; base?: string; ops?: boolean }) {
  const today = todayIST(), now = today.slice(0, 7);
  const m = month && /^\d{4}-\d{2}$/.test(month) && month <= now ? month : now;
  const from = `${m}-01`, to = monthEnd(m);
  const [people, { data: depts }, tasks, reports] = await Promise.all([
    attendanceMonth(m),
    sb.from("departments").select("id, name, head_id, profiles!departments_head_id_fkey(full_name)").order("sort_order"),
    allRows((a, b) => sb.from("tasks").select("assignee_id, status, done_at, due_on").or(`status.neq.done,done_at.gte.${from}`).order("id").range(a, b)),
    allRows((a, b) => sb.from("daily_reports").select("user_id").gte("day", from).lte("day", to).order("day").range(a, b)),
  ]);
  const work = (id: string) => ({
    done: tasks.filter((t) => t.assignee_id === id && t.status === "done" && t.done_at && t.done_at.slice(0, 10) <= to).length,
    overdue: tasks.filter((t) => t.assignee_id === id && t.status !== "done" && t.due_on && t.due_on < today).length,
    reports: reports.filter((r) => r.user_id === id).length,
  });
  const rows = people.map((p) => ({ ...p, ...work(p.id) }));
  const groups = [...(depts ?? []).map((d) => ({ id: d.id, name: d.name, head: d.profiles?.full_name ?? null })), { id: "", name: "", head: null }]
    .map((g) => ({ ...g, people: rows.filter((p) => p.dept === g.name) })).filter((g) => g.name || g.people.length);
  const total = (xs: typeof rows, k: "present" | "late" | "leave" | "absent" | "done" | "overdue" | "reports") => xs.reduce((a, x) => a + x[k], 0);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-navy">{monthLabel(m)}</h2>
        <nav className="flex gap-2 text-sm" aria-label="Month"><a className="btn-ghost px-3 py-1.5" href={`${base}${base.includes("?") ? "&" : "?"}m=${shift(m, -1)}`}>← {monthLabel(shift(m, -1))}</a>
          {m < now ? <a className="btn-ghost px-3 py-1.5" href={`${base}${base.includes("?") ? "&" : "?"}m=${shift(m, 1)}`}>{monthLabel(shift(m, 1))} →</a> : null}</nav>
      </div>
      <section className="card overflow-x-auto p-0">
        <table className="table"><thead><tr><th>Department</th><th>People</th><th>Days present</th><th>Late</th><th>Leave days</th><th>Absent days</th><th>Tasks done</th><th>Overdue now</th><th>Daily reports</th></tr></thead>
          <tbody>{groups.map((g) => (
            <Fragment key={g.name || "none"}>
              <tr className="bg-mist/50">
                <td>{ops && g.id ? <a className="font-bold text-navy underline" href={`/operations/departments/${g.id}`}>{g.name}</a> : <b className="text-navy">{g.name || "No department"}</b>}<p className="muted text-xs">{g.name ? (g.head ? `Head: ${g.head}` : "No head set") : "Set departments in Team"}{!ops && MORE[g.name] ? <> · <a className="underline" href={MORE[g.name][0]}>{MORE[g.name][1]}</a></> : null}</p></td>
                <td>{g.people.length}</td><td>{total(g.people, "present")}</td><td>{total(g.people, "late")}</td><td>{total(g.people, "leave")}</td>
                <td className={total(g.people, "absent") ? "text-red-600" : undefined}>{total(g.people, "absent")}</td><td>{total(g.people, "done")}</td>
                <td className={total(g.people, "overdue") ? "font-semibold text-red-600" : undefined}>{total(g.people, "overdue")}</td><td>{total(g.people, "reports")}</td>
              </tr>
              {g.people.map((p) => <tr key={p.id} className="text-sm"><td className="pl-8">{ops ? p.name : <a className="hover:underline" href={`/admin/team/${p.id}`}>{p.name}</a>}</td><td /><td>{p.present}</td><td>{p.late}</td><td>{p.leave}</td>
                <td className={p.absent ? "text-red-600" : undefined}>{p.absent}</td><td>{p.done}</td><td className={p.overdue ? "text-red-600" : undefined}>{p.overdue}</td><td>{p.reports}</td></tr>)}
            </Fragment>))}</tbody></table>
        {!rows.length ? <p className="muted p-5">No team members yet. Add them in Team.</p> : null}
      </section>
      <p className="muted mt-3 text-xs">Attendance and leave as in HR (admins aren&apos;t counted). Absent: working days so far with no check-in and no leave. Overdue is as of today; the other columns are for {monthLabel(m)}.</p>
    </>
  );
}
