import Link from "next/link";
import type { ReactNode } from "react";
import { meFor, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { addDays, holidaySet, hrSettings, niceDay, STAFF_ROLES, weekday } from "@/lib/hr";
import { PRIORITY, TASK_STATUS, workFor, type Priority, type TaskStatus } from "@/lib/work";
import { addComment, deleteTask, saveTask, setTaskStatus } from "@/app/actions/work";
import { Flash, PageTitle, when } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import LeaveRequest from "../hr/LeaveRequest";
import type { Tables } from "@/lib/database.types";

type Task = Tables<"tasks">;

// Everyone's daily page: what's waiting for their approval, their tasks (overdue, today, coming up),
// tasks they gave or that their team is doing, and a form to add one.
export default async function MyWork({ sp }: { sp: { ok?: string; error?: string } }) {
  const { user, profile } = await requireStaff();
  const sb = await createClient(), db = createAdminClient();
  const today = todayIST(), here = workFor(profile.role), isAdmin = profile.role === "admin", isHr = isAdmin || profile.role === "hr";
  const isSalesLead = profile.role === "counsellor" && profile.sales_level !== "bda";
  const [{ data: tasks }, { data: people }, { data: reportsData }, { data: myLeave }, hrLeave, links, cash, s, hols, { data: att }] = await Promise.all([
    sb.from("tasks").select("*").or(`status.neq.done,done_at.gte.${addDays(today, -7)}`).order("due_on", { ascending: true, nullsFirst: false }).order("created_at"),
    sb.from("profiles").select("id, full_name, email, role").in("role", [...STAFF_ROLES]).eq("is_demo", false).order("full_name"),
    isAdmin ? Promise.resolve({ data: null }) : sb.rpc("my_reports"),
    sb.from("leave_requests").select("*").eq("manager_id", user.id).eq("status", "manager").order("from_day"),
    isHr ? sb.from("leave_requests").select("id", { count: "exact", head: true }).eq("status", "hr").neq("user_id", user.id) : Promise.resolve({ count: 0 }),
    isAdmin || isSalesLead ? db.from("registration_links").select("created_by").eq("approval", "needed").eq("cancelled", false) : Promise.resolve({ data: [] }),
    isAdmin ? db.from("cash_logs").select("id", { count: "exact", head: true }).eq("status", "pending") : Promise.resolve({ count: 0 }),
    hrSettings(), holidaySet(today, today),
    sb.from("staff_attendance").select("check_in").eq("user_id", user.id).eq("day", today).maybeSingle(),
  ]);
  const tree = isSalesLead ? ((await sb.rpc("my_sales_tree")).data ?? []) : [];
  const discounts = (links.data ?? []).filter((l) => isAdmin || (l.created_by && tree.includes(l.created_by))).length;
  const reports = reportsData ?? [];
  const team = people ?? [];
  const name = (id: string | null) => { const p = team.find((x) => x.id === id); return p ? p.full_name || p.email || "-" : "someone"; };
  const assignable = (isAdmin ? team : team.filter((p) => p.id === user.id || reports.includes(p.id))).sort((a, b) => Number(b.id === user.id) - Number(a.id === user.id)); // "Myself" first
  const canManage = (t: Task) => isAdmin || t.created_by === user.id || reports.includes(t.assignee_id);
  const all = tasks ?? [];
  const { data: comments } = all.length ? await sb.from("task_comments").select("*").in("task_id", all.map((t) => t.id)).order("created_at") : { data: [] };
  const mine = all.filter((t) => t.assignee_id === user.id), others = all.filter((t) => t.assignee_id !== user.id);
  const open = mine.filter((t) => t.status !== "done");
  const groups: [string, Task[]][] = [
    ["Overdue", open.filter((t) => t.due_on && t.due_on < today)], ["Today", open.filter((t) => t.due_on === today)],
    ["Coming up", open.filter((t) => t.due_on && t.due_on > today)], ["No due date", open.filter((t) => !t.due_on)],
  ];
  const working = !s.weekOff.includes(weekday(today)) && !hols.has(today);
  const inbox: [number, ReactNode][] = [
    [hrLeave.count ?? 0, <Link key="hr" href="/hr/leave" className="text-brand-600 underline">leave request{hrLeave.count === 1 ? "" : "s"} waiting for HR</Link>],
    [discounts, <Link key="d" href={isAdmin ? "/admin/sales#approvals" : "/sales/team#approvals"} className="text-brand-600 underline">discount{discounts === 1 ? "" : "s"} to approve</Link>],
    [cash.count ?? 0, <Link key="c" href="/admin/dues#cash" className="text-brand-600 underline">cash payment{cash.count === 1 ? "" : "s"} to confirm</Link>],
  ];
  const waiting = (myLeave?.length ?? 0) + inbox.reduce((a, [n]) => a + n, 0);

  const due = (t: Task) => !t.due_on ? null : t.status !== "done" && t.due_on < today ? <span className="font-semibold text-red-700">Overdue · {niceDay(t.due_on)}</span>
    : t.due_on === today ? <span className="font-semibold text-amber-700">Due today</span> : <span>Due {niceDay(t.due_on)}</span>;
  const statusBtn = (t: Task, status: TaskStatus, label: string, primary = false) => (
    <form action={setTaskStatus}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="status" value={status} /><button className={`${primary ? "btn" : "btn-ghost"} !h-8 !px-3 text-sm`}>{label}</button></form>);
  const row = (t: Task) => {
    const c = (comments ?? []).filter((x) => x.task_id === t.id);
    return (
      <li key={t.id} id={`task-${t.id}`} className="scroll-mt-6 py-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className={`size-2.5 shrink-0 rounded-full ${PRIORITY[t.priority as Priority][1]}`} title={`${PRIORITY[t.priority as Priority][0]} priority`} />
          <span className={`font-semibold ${t.status === "done" ? "text-slate-400 line-through" : "text-navy"}`}>{t.title}</span>
          {t.status === "doing" ? <span className="pill bg-indigo-50 text-indigo-700">In progress</span> : null}
          <span className="text-xs text-slate-500">{[t.assignee_id !== user.id ? `for ${name(t.assignee_id)}` : t.created_by && t.created_by !== user.id ? `from ${name(t.created_by)}` : null].filter(Boolean).join(" · ")}</span>
          <span className="text-xs">{due(t)}</span>
          <div className="ml-auto flex flex-wrap gap-2">
            {t.assignee_id === user.id || canManage(t) ? t.status === "todo" ? <>{statusBtn(t, "doing", "Start")}{statusBtn(t, "done", "Done", true)}</>
              : t.status === "doing" ? statusBtn(t, "done", "Done", true) : statusBtn(t, "todo", "Reopen") : null}
          </div>
        </div>
        <details className="mt-1 pl-5">
          <summary className="cursor-pointer text-xs text-slate-500">{[t.details ? "Details" : null, c.length ? `${c.length} comment${c.length === 1 ? "" : "s"}` : "Comment", canManage(t) ? "Edit" : null].filter(Boolean).join(" · ")}</summary>
          <div className="mt-2 space-y-3">
            {t.details ? <p className="whitespace-pre-line text-sm text-slate-700">{t.details}</p> : null}
            <p className="text-xs text-slate-500">Given by {t.created_by === user.id ? "you" : name(t.created_by)} · {when(t.created_at)}{t.done_at ? ` · done ${when(t.done_at)}` : ""}</p>
            {c.length ? <ul className="space-y-1.5">{c.map((x) => <li key={x.id} className="rounded-lg bg-mist px-3 py-2 text-sm"><b>{x.author_id === user.id ? "You" : name(x.author_id)}</b> <span className="text-xs text-slate-500">{when(x.created_at)}</span><p className="whitespace-pre-line">{x.body}</p></li>)}</ul> : null}
            <form action={addComment} className="flex gap-2"><input type="hidden" name="task_id" value={t.id} /><input className="input !h-9 flex-1" name="body" required maxLength={2000} placeholder="Add a comment…" aria-label={`Comment on ${t.title}`} /><button className="btn-ghost !h-9">Send</button></form>
            {canManage(t) ? <div className="flex flex-wrap items-end gap-3 border-t border-line pt-3">
              {taskForm(t)}
              <form action={deleteTask}><input type="hidden" name="id" value={t.id} /><Confirm message={`Delete “${t.title}”?`} className="h-9 text-sm text-red-600 underline">Delete</Confirm></form>
            </div> : null}
          </div>
        </details>
      </li>
    );
  };
  const taskForm = (t?: Task) => (
    <form action={saveTask} className={t ? "flex flex-1 flex-wrap items-end gap-2" : "space-y-3"}>
      {t ? <input type="hidden" name="id" value={t.id} /> : null}
      <label className={`block ${t ? "min-w-48 flex-1" : ""}`}><span className="label">Task</span><input className="input" name="title" required maxLength={200} defaultValue={t?.title} placeholder={t ? undefined : "e.g. Call back yesterday's walk-ins"} /></label>
      {t ? null : <label className="block"><span className="label">Details (optional)</span><textarea className="input min-h-16" name="details" maxLength={4000} /></label>}
      <div className={t ? "contents" : "grid grid-cols-2 gap-3"}>
        <label className="block"><span className="label">For</span><select className="input" name="assignee_id" defaultValue={t?.assignee_id ?? user.id}>{assignable.map((p) => <option key={p.id} value={p.id}>{p.id === user.id ? "Myself" : p.full_name || p.email}</option>)}</select></label>
        <label className="block"><span className="label">Due</span><input className="input" type="date" name="due_on" defaultValue={t?.due_on ?? ""} /></label>
      </div>
      <label className="block"><span className="label">Priority</span><select className="input" name="priority" defaultValue={t?.priority ?? "normal"}>{Object.entries(PRIORITY).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
      {t ? <input type="hidden" name="details" value={t.details ?? ""} /> : null}
      <button className="btn">{t ? "Save" : "Add task"}</button>
    </form>
  );

  return (
    <>
      <PageTitle title="My Work" sub={`${niceDay(today)} · ${open.length} open task${open.length === 1 ? "" : "s"}${waiting ? ` · ${waiting} waiting for you` : ""}`} />
      <Flash ok={sp.ok} error={sp.error} />
      {!isAdmin && working && !att?.check_in ? <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">You haven&apos;t checked in today. <Link href={meFor(profile.role)} className="font-semibold underline">Check in on My HR</Link></p> : null}

      {waiting ? <section id="approvals" className="card mb-6 scroll-mt-6">
        <h2 className="font-bold text-navy">Waiting for you</h2>
        {inbox.some(([n]) => n) ? <ul className="mt-2 space-y-1 text-sm">{inbox.filter(([n]) => n).map(([n, l], i) => <li key={i}><b>{n}</b> {l}</li>)}</ul> : null}
        {myLeave?.length ? <div className="mt-2 divide-y divide-line">{myLeave.map((r) => <LeaveRequest key={r.id} r={r} name={name(r.user_id)} back={`${here}#approvals`} extra="reports to you" />)}</div> : null}
      </section> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <section className="card">
            <h2 className="font-bold text-navy">My tasks</h2>
            {open.length ? groups.filter(([, l]) => l.length).map(([g, l]) => (
              <div key={g} className="mt-3"><h3 className={`text-xs font-semibold uppercase tracking-wide ${g === "Overdue" ? "text-red-700" : "text-slate-500"}`}>{g} ({l.length})</h3><ul className="divide-y divide-line">{l.map(row)}</ul></div>))
              : <p className="muted mt-2 text-sm">Nothing open. Add a task, or enjoy the calm.</p>}
            {mine.some((t) => t.status === "done") ? <details className="mt-4"><summary className="cursor-pointer text-sm text-slate-500">Done in the last 7 days ({mine.filter((t) => t.status === "done").length})</summary><ul className="divide-y divide-line">{mine.filter((t) => t.status === "done").map(row)}</ul></details> : null}
          </section>
          {others.length ? <section className="card">
            <h2 className="font-bold text-navy">{isAdmin ? "Everyone else's tasks" : reports.length ? "Tasks you gave and your team's" : "Tasks you gave"}</h2>
            <ul className="divide-y divide-line">{others.filter((t) => t.status !== "done").map(row)}</ul>
            {others.some((t) => t.status === "done") ? <details className="mt-2"><summary className="cursor-pointer text-sm text-slate-500">Done in the last 7 days ({others.filter((t) => t.status === "done").length})</summary><ul className="divide-y divide-line">{others.filter((t) => t.status === "done").map(row)}</ul></details> : null}
          </section> : null}
        </div>
        <section className="card self-start xl:sticky xl:top-6">
          <h2 className="mb-3 font-bold text-navy">New task</h2>
          {taskForm()}
          <p className="muted mt-3 text-xs">{assignable.length > 1 ? "You can give tasks to yourself and anyone who works under you. They get an email." : "Tasks you add here are just for you."} {Object.values(TASK_STATUS).join(" → ")}.</p>
        </section>
      </div>
    </>
  );
}
