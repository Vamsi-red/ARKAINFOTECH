import Link from "next/link";
import type { ReactNode } from "react";
import { meFor, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { addDays, holidaySet, hrSettings, niceDay, STAFF_ROLES, weekday } from "@/lib/hr";
import { fileLabel, PRIORITY, TASK_STATUS, workFor, type Priority, type TaskStatus } from "@/lib/work";
import { addComment, deleteTask, saveTask, setTaskStatus } from "@/app/actions/work";
import { Flash, PageTitle, when } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import Uploader from "@/components/app/Uploader";
import LeaveRequest from "../hr/LeaveRequest";
import { Alerts, Meetings, Projects, Reports, Team, type Ctx } from "./Ops";
import { MyActivity, Performance } from "./Mine";
import { MyCalendar } from "./MyCalendar";
import { Approvals } from "./Approvals";
import { DeptWorkspace } from "../DeptWorkspace";
import { Documents, Requests } from "./Requests";
import type { Tables } from "@/lib/database.types";
import { has } from "@/lib/roles";

type Task = Tables<"tasks">;
type Sp = { ok?: string; error?: string; tab?: string; project?: string; day?: string; m?: string; who?: string; before?: string };

// Everyone's daily page, in tabs: tasks (with what's waiting for their approval), daily report, their team (managers and admins),
// meetings, projects and notifications.
export default async function MyWork({ sp }: { sp: Sp }) {
  const { user, profile } = await requireStaff();
  const sb = await createClient(), db = createAdminClient();
  const isAdmin = profile.role === "admin", here = workFor(profile.role), today = todayIST();
  const [{ data: people }, { data: reportsData }, { count: unread }, { data: heads }] = await Promise.all([
    sb.from("profiles").select("id, full_name, email, role").in("role", [...STAFF_ROLES]).eq("is_demo", false).order("full_name"),
    isAdmin ? Promise.resolve({ data: null }) : sb.rpc("my_reports"),
    sb.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    db.from("departments").select("id, name").eq("head_id", user.id).order("sort_order"),
  ]);
  const team = people ?? [], reports = reportsData ?? [];
  const name = (id: string | null) => { const p = team.find((x) => x.id === id); return p ? p.full_name || p.email || "-" : "someone"; };
  const ctx: Ctx = { me: user.id, profile, role: profile.role, isAdmin, reports, team, name, here, today, sb, db };
  const tabs: [string, string][] = [["tasks", "Tasks"], ["approvals", "Approvals"], ["reports", "Daily report"], ...(isAdmin || has(profile, "operations") || reports.length ? [["team", "Team"] as [string, string]] : []), ["calendar", "Calendar"], ["meetings", "Meetings"], ["projects", "Projects"], ...(heads?.length ? [["department", heads.length > 1 ? "My departments" : "My department"] as [string, string]] : []), ["requests", "Requests"], ["documents", "Documents"],
    ...(isAdmin ? [] : [["performance", "My performance"] as [string, string]]), ["activity", "Activity"], ["alerts", unread ? `Notifications (${unread})` : "Notifications"]];
  const tab = tabs.some(([k]) => k === sp.tab) ? sp.tab! : "tasks";
  return (
    <>
      <PageTitle title="My Work" sub={niceDay(today)} />
      <nav className="mb-5 flex flex-wrap gap-1 border-b border-line" aria-label="My Work sections">
        {tabs.map(([k, l]) => <Link key={k} href={k === "tasks" ? here : `${here}?tab=${k}`} aria-current={tab === k ? "page" : undefined}
          className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${tab === k ? "border-brand text-brand-600" : "border-transparent text-slate-500 hover:text-navy"}`}>{l}</Link>)}
      </nav>
      <Flash ok={sp.ok} error={sp.error} />
      {tab === "approvals" ? <Approvals c={ctx} /> : tab === "calendar" ? <MyCalendar c={ctx} month={sp.m} /> : tab === "department" ? <MyDepartment heads={heads!} pick={sp.day} here={here} /> : tab === "reports" ? <Reports c={ctx} day={sp.day} /> : tab === "team" ? <Team c={ctx} day={sp.day} /> : tab === "meetings" ? <Meetings c={ctx} />
        : tab === "projects" ? <Projects c={ctx} /> : tab === "performance" ? <Performance c={ctx} month={sp.m} /> : tab === "activity" ? <MyActivity c={ctx} who={sp.who} before={sp.before} /> : tab === "requests" ? <Requests c={ctx} /> : tab === "documents" ? <Documents c={ctx} /> : tab === "alerts" ? <Alerts c={ctx} unread={unread ?? 0} /> : <Tasks c={ctx} project={sp.project} />}
    </>
  );
}

async function Tasks({ c, project }: { c: Ctx; project?: string }) {
  const { me, profile, role, isAdmin, reports, team, name, here, today, sb, db } = c;
  const isHr = isAdmin || has(profile, "hr"), isFinance = isAdmin || has(profile, "accounts"), isSalesLead = role === "counsellor" && profile.sales_level !== "bda";
  const [{ data: tasks }, { data: myLeave }, hrLeave, links, cash, claims, s, hols, { data: att }, { data: projects }, toPublish] = await Promise.all([
    sb.from("tasks").select("*").or(`status.neq.done,done_at.gte.${addDays(today, -7)}`).order("due_on", { ascending: true, nullsFirst: false }).order("created_at"),
    sb.from("leave_requests").select("*").eq("manager_id", me).eq("status", "manager").order("from_day"),
    isHr ? sb.from("leave_requests").select("id", { count: "exact", head: true }).eq("status", "hr").neq("user_id", me) : Promise.resolve({ count: 0 }),
    isAdmin || isSalesLead ? db.from("registration_links").select("created_by").eq("approval", "needed").eq("cancelled", false) : Promise.resolve({ data: [] }),
    isFinance ? db.from("cash_logs").select("id", { count: "exact", head: true }).eq("status", "pending") : Promise.resolve({ count: 0 }),
    isFinance ? db.from("expenses").select("id", { count: "exact", head: true }).eq("status", "submitted").neq("claimed_by", me) : Promise.resolve({ count: 0 }),
    hrSettings(), holidaySet(today, today),
    sb.from("staff_attendance").select("check_in").eq("user_id", me).eq("day", today).maybeSingle(),
    sb.from("projects").select("id, name, status").order("name"),
    isAdmin ? Promise.all((["courses", "posts"] as const).map((t) => db.from(t).select("id", { count: "exact", head: true }).not("review_at", "is", null).then((r) => r.count ?? 0))) : [0, 0],
  ]);
  const tree = isSalesLead ? ((await sb.rpc("my_sales_tree")).data ?? []) : [];
  const head = { count: "exact", head: true } as const, me_ = meFor(role);
  const isPlacement = isAdmin || has(profile, "placement"), isOps = isAdmin || has(profile, "operations");
  const [toApprove, toBuy, openIssues, myIssues] = await Promise.all([
    isOps ? db.from("purchase_requests").select("id", head).eq("status", "requested").neq("requested_by", me) : Promise.resolve({ count: 0 }),
    isFinance ? db.from("purchase_requests").select("id", head).eq("status", "approved").is("expense_id", null) : Promise.resolve({ count: 0 }),
    isOps ? db.from("issues").select("id", head).eq("status", "open").is("assignee_id", null) : Promise.resolve({ count: 0 }),
    db.from("issues").select("id", head).eq("assignee_id", me).neq("status", "resolved"),
  ]);
  const [hrReqs, feedback, toReview, selfDue, hrReviews, resigned, exits, applied, goals] = await Promise.all([
    isHr ? sb.from("hr_requests").select("id", head).eq("status", "open").neq("user_id", me) : Promise.resolve({ count: 0 }),
    sb.from("interviews").select("id", head).eq("interviewer_id", me).eq("result", "pending").lte("at", new Date().toISOString()),
    sb.from("reviews").select("id", head).eq("reviewer_id", me).eq("status", "manager"),
    sb.from("reviews").select("id", head).eq("user_id", me).eq("status", "self"),
    isHr ? sb.from("reviews").select("id", head).eq("status", "manager").is("reviewer_id", null).neq("user_id", me) : Promise.resolve({ count: 0 }),
    isHr ? sb.from("resignations").select("id", head).eq("status", "submitted").neq("user_id", me) : Promise.resolve({ count: 0 }),
    isHr ? sb.from("resignations").select("id", head).eq("status", "accepted").lte("last_day", today).neq("user_id", me) : Promise.resolve({ count: 0 }),
    isPlacement ? sb.from("placement_applications").select("id", head).eq("status", "applied") : Promise.resolve({ count: 0 }),
    sb.from("reviews").select("id", head).eq("reviewer_id", me).eq("status", "self").is("goals", null),
  ]);
  const discounts = (links.data ?? []).filter((l) => isAdmin || (l.created_by && tree.includes(l.created_by))).length;
  const assignable = (isAdmin ? team : team.filter((p) => p.id === me || reports.includes(p.id))).sort((a, b) => Number(b.id === me) - Number(a.id === me)); // "Myself" first
  const canManage = (t: Task) => isAdmin || t.created_by === me || reports.includes(t.assignee_id);
  const proj = (projects ?? []).find((p) => p.id === project);
  const all = (tasks ?? []).filter((t) => !proj || t.project_id === proj.id);
  const meetingIds = [...new Set(all.map((t) => t.meeting_id).filter((x): x is string => !!x))];
  const [{ data: comments }, { data: meetings }] = await Promise.all([
    all.length ? sb.from("task_comments").select("*").in("task_id", all.map((t) => t.id)).order("created_at") : Promise.resolve({ data: [] }),
    meetingIds.length ? sb.from("meetings").select("id, title").in("id", meetingIds) : Promise.resolve({ data: [] }),
  ]);
  const files = (comments ?? []).map((x) => x.file_path).filter((x): x is string => !!x);
  const signed = files.length ? (await sb.storage.from("work-files").createSignedUrls(files, 3600)).data ?? [] : [];
  const fileUrl = (path: string) => signed.find((f) => f.path === path)?.signedUrl ?? undefined;
  const mine = all.filter((t) => t.assignee_id === me), others = all.filter((t) => t.assignee_id !== me);
  const open = mine.filter((t) => t.status !== "done");
  const groups: [string, Task[]][] = [
    ["Overdue", open.filter((t) => t.due_on && t.due_on < today)], ["Today", open.filter((t) => t.due_on === today)],
    ["Coming up", open.filter((t) => t.due_on && t.due_on > today)], ["No due date", open.filter((t) => !t.due_on)],
  ];
  const working = !s.weekOff.includes(weekday(today)) && !hols.has(today);
  const inbox: [number, ReactNode][] = [
    [hrLeave.count ?? 0, <Link key="hr" href="/hr/leave" className="text-brand-600 underline">leave request{hrLeave.count === 1 ? "" : "s"} waiting for HR</Link>],
    [discounts, <Link key="d" href={isAdmin ? "/admin/sales#approvals" : "/sales/team#approvals"} className="text-brand-600 underline">discount{discounts === 1 ? "" : "s"} to approve</Link>],
    [cash.count ?? 0, <Link key="c" href={isAdmin ? "/admin/dues#cash" : "/accounts/dues#cash"} className="text-brand-600 underline">cash payment{cash.count === 1 ? "" : "s"} to confirm</Link>],
    [claims.count ?? 0, <Link key="e" href="/accounts/expenses#claims" className="text-brand-600 underline">expense claim{claims.count === 1 ? "" : "s"} to approve</Link>],
    [toPublish[0], <Link key="co" href="/admin/courses" className="text-brand-600 underline">course{toPublish[0] === 1 ? "" : "s"} waiting for your approval to go live</Link>],
    [toPublish[1], <Link key="po" href="/admin/blog" className="text-brand-600 underline">blog post{toPublish[1] === 1 ? "" : "s"} waiting for your approval to go live</Link>],
    [hrReqs.count ?? 0, <Link key="rq" href="/hr/requests" className="text-brand-600 underline">request{hrReqs.count === 1 ? "" : "s"} to HR to answer</Link>],
    [feedback.count ?? 0, <Link key="iv" href={`${me_}#interviews`} className="text-brand-600 underline">interview{feedback.count === 1 ? "" : "s"} to give feedback on</Link>],
    [goals.count ?? 0, <Link key="gl" href={`${me_}#goals`} className="text-brand-600 underline">{goals.count === 1 ? "person" : "people"} in your team without goals for their review</Link>],
    [toReview.count ?? 0, <Link key="rv" href={`${me_}#to-review`} className="text-brand-600 underline">performance review{toReview.count === 1 ? "" : "s"} to write for your team</Link>],
    [hrReviews.count ?? 0, <Link key="hv" href="/hr/reviews" className="text-brand-600 underline">performance review{hrReviews.count === 1 ? "" : "s"} for HR to write</Link>],
    [resigned.count ?? 0, <Link key="rs" href="/hr/exits" className="text-brand-600 underline">resignation{resigned.count === 1 ? "" : "s"} to answer</Link>],
    [exits.count ?? 0, <Link key="ex" href="/hr/exits" className="text-brand-600 underline">exit{exits.count === 1 ? "" : "s"} past the last day with the checklist still open</Link>],
    [applied.count ?? 0, <Link key="pa" href="/placement-cell" className="text-brand-600 underline">placement application{applied.count === 1 ? "" : "s"} to review</Link>],
    [toApprove.count ?? 0, <Link key="pr" href="/operations/purchases" className="text-brand-600 underline">purchase request{toApprove.count === 1 ? "" : "s"} to approve</Link>],
    [toBuy.count ?? 0, <Link key="pb" href="/accounts/purchases" className="text-brand-600 underline">approved purchase{toBuy.count === 1 ? "" : "s"} to buy</Link>],
    [openIssues.count ?? 0, <Link key="is" href="/operations/issues" className="text-brand-600 underline">issue{openIssues.count === 1 ? "" : "s"} nobody is on yet</Link>],
    [myIssues.count ?? 0, <Link key="im" href={`${here}?tab=requests`} className="text-brand-600 underline">issue{myIssues.count === 1 ? "" : "s"} given to you</Link>],
    [selfDue.count ?? 0, <Link key="sv" href={`${me_}#reviews`} className="text-brand-600 underline">self-assessment{selfDue.count === 1 ? "" : "s"} to write</Link>],
  ];
  const waiting = (myLeave?.length ?? 0) + inbox.reduce((a, [n]) => a + n, 0);
  const back = proj ? `${here}?project=${proj.id}` : here;

  const due = (t: Task) => !t.due_on ? null : t.status !== "done" && t.due_on < today ? <span className="font-semibold text-red-700">Overdue · {niceDay(t.due_on)}</span>
    : t.due_on === today ? <span className="font-semibold text-amber-700">Due today</span> : <span>Due {niceDay(t.due_on)}</span>;
  const statusBtn = (t: Task, status: TaskStatus, label: string, primary = false) => (
    <form action={setTaskStatus}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="status" value={status} /><input type="hidden" name="back" value={back} /><button className={`${primary ? "btn" : "btn-ghost"} !h-8 !px-3 text-sm`}>{label}</button></form>);
  const row = (t: Task) => {
    const cm = (comments ?? []).filter((x) => x.task_id === t.id);
    const p = (projects ?? []).find((x) => x.id === t.project_id), m = (meetings ?? []).find((x) => x.id === t.meeting_id);
    return (
      <li key={t.id} id={`task-${t.id}`} className="scroll-mt-6 py-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className={`size-2.5 shrink-0 rounded-full ${PRIORITY[t.priority as Priority][1]}`} title={`${PRIORITY[t.priority as Priority][0]} priority`} />
          <span className={`font-semibold ${t.status === "done" ? "text-slate-400 line-through" : "text-navy"}`}>{t.title}</span>
          {t.status === "doing" ? <span className="pill bg-indigo-50 text-indigo-700">In progress</span> : null}
          {p && !proj ? <Link href={`${here}?project=${p.id}`} className="pill bg-mist text-slate-600 hover:text-navy">{p.name}</Link> : null}
          {t.meeting_id ? <Link href={`${here}?tab=meetings#meeting-${t.meeting_id}`} className="pill bg-amber-50 text-amber-800">From {m ? `“${m.title}”` : "a meeting"}</Link> : null}
          <span className="text-xs text-slate-500">{t.assignee_id !== me ? `for ${name(t.assignee_id)}` : t.created_by && t.created_by !== me ? `from ${name(t.created_by)}` : null}</span>
          <span className="text-xs">{due(t)}</span>
          <div className="ml-auto flex flex-wrap gap-2">
            {t.assignee_id === me || canManage(t) ? t.status === "todo" ? <>{statusBtn(t, "doing", "Start")}{statusBtn(t, "done", "Done", true)}</>
              : t.status === "doing" ? statusBtn(t, "done", "Done", true) : statusBtn(t, "todo", "Reopen") : null}
          </div>
        </div>
        <details className="mt-1 pl-5">
          <summary className="cursor-pointer text-xs text-slate-500">{[t.details ? "Details" : null, cm.length ? `${cm.length} comment${cm.length === 1 ? "" : "s"}` : "Comment or file", canManage(t) ? "Edit" : null].filter(Boolean).join(" · ")}</summary>
          <div className="mt-2 space-y-3">
            {t.details ? <p className="whitespace-pre-line text-sm text-slate-700">{t.details}</p> : null}
            <p className="text-xs text-slate-500">Given by {t.created_by === me ? "you" : name(t.created_by)} · {when(t.created_at)}{t.done_at ? ` · done ${when(t.done_at)}` : ""}</p>
            {cm.length ? <ul className="space-y-1.5">{cm.map((x) => <li key={x.id} className="rounded-lg bg-mist px-3 py-2 text-sm"><b>{x.author_id === me ? "You" : name(x.author_id)}</b> <span className="text-xs text-slate-500">{when(x.created_at)}</span>
              {x.body ? <p className="whitespace-pre-line">{x.body}</p> : null}
              {x.file_path ? <p>Attachment: {fileUrl(x.file_path) ? <a href={fileUrl(x.file_path)} target="_blank" rel="noopener noreferrer" className="text-brand-600 underline">{fileLabel(x.file_path)}</a> : fileLabel(x.file_path)}</p> : null}</li>)}</ul> : null}
            <form action={addComment} className="space-y-2"><input type="hidden" name="task_id" value={t.id} />
              <div className="flex gap-2"><input className="input !h-9 flex-1" name="body" maxLength={2000} placeholder="Add a comment…" aria-label={`Comment on ${t.title}`} /><button className="btn-ghost !h-9">Send</button></div>
              <Uploader bucket="work-files" folder={`tasks/${t.id}`} name="file_path" label="Attach a file (optional, up to 20 MB), then press Send" accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.zip" />
            </form>
            {canManage(t) ? <div className="flex flex-wrap items-end gap-3 border-t border-line pt-3">
              {taskForm(t)}
              <form action={deleteTask}><input type="hidden" name="id" value={t.id} /><Confirm message={`Delete “${t.title}”?`} className="h-9 text-sm text-red-600 underline">Delete</Confirm></form>
            </div> : null}
          </div>
        </details>
      </li>
    );
  };
  const active = (projects ?? []).filter((p) => p.status === "active" || p.id === proj?.id);
  const taskForm = (t?: Task) => (
    <form action={saveTask} className={t ? "flex flex-1 flex-wrap items-end gap-2" : "space-y-3"}>
      {t ? <input type="hidden" name="id" value={t.id} /> : null}
      <label className={`block ${t ? "min-w-48 flex-1" : ""}`}><span className="label">Task</span><input className="input" name="title" required maxLength={200} defaultValue={t?.title} placeholder={t ? undefined : "e.g. Call back yesterday's walk-ins"} /></label>
      {t ? null : <label className="block"><span className="label">Details (optional)</span><textarea className="input min-h-16" name="details" maxLength={4000} /></label>}
      <div className={t ? "contents" : "grid grid-cols-2 gap-3"}>
        <label className="block"><span className="label">For</span><select className="input" name="assignee_id" defaultValue={t?.assignee_id ?? me}>
          {(t && !assignable.some((p) => p.id === t.assignee_id) ? [...assignable, ...team.filter((p) => p.id === t.assignee_id)] : assignable).map((p) => <option key={p.id} value={p.id}>{p.id === me ? "Myself" : p.full_name || p.email}</option>)}</select></label>
        <label className="block"><span className="label">Due</span><input className="input" type="date" name="due_on" defaultValue={t?.due_on ?? ""} /></label>
        <label className="block"><span className="label">Priority</span><select className="input" name="priority" defaultValue={t?.priority ?? "normal"}>{Object.entries(PRIORITY).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="block"><span className="label">Project</span><select className="input" name="project_id" defaultValue={t ? t.project_id ?? "" : proj?.id ?? ""}><option value="">None</option>{active.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      </div>
      {t ? <input type="hidden" name="details" value={t.details ?? ""} /> : null}
      <button className="btn">{t ? "Save" : "Add task"}</button>
    </form>
  );

  return (
    <>
      {!isAdmin && working && !att?.check_in ? <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">You haven&apos;t checked in today. <Link href={meFor(role)} className="font-semibold underline">Check in on My HR</Link></p> : null}

      {waiting && !proj ? <section id="approvals" className="card mb-6 scroll-mt-6">
        <h2 className="flex flex-wrap items-baseline justify-between gap-2 font-bold text-navy">Waiting for you<Link href={`${here}?tab=approvals`} className="text-sm font-semibold text-brand-600 underline">See each one in Approvals</Link></h2>
        {inbox.some(([n]) => n) ? <ul className="mt-2 space-y-1 text-sm">{inbox.filter(([n]) => n).map(([n, l], i) => <li key={i}><b>{n}</b> {l}</li>)}</ul> : null}
        {myLeave?.length ? <div className="mt-2 divide-y divide-line">{myLeave.map((r) => <LeaveRequest key={r.id} r={r} name={name(r.user_id)} back={`${here}#approvals`} extra="reports to you" />)}</div> : null}
      </section> : null}
      {proj ? <p className="mb-4 rounded-xl bg-mist px-4 py-3 text-sm">Showing tasks in <b>{proj.name}</b>{proj.status === "done" ? " (finished)" : ""}. <Link href={here} className="text-brand-600 underline">Show all tasks</Link> · <Link href={`${here}?tab=projects`} className="text-brand-600 underline">All projects</Link></p> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <section className="card">
            <h2 className="font-bold text-navy">My tasks <span className="font-normal text-slate-500">({open.length} open)</span></h2>
            {open.length ? groups.filter(([, l]) => l.length).map(([g, l]) => (
              <div key={g} className="mt-3"><h3 className={`text-xs font-semibold uppercase tracking-wide ${g === "Overdue" ? "text-red-700" : "text-slate-500"}`}>{g} ({l.length})</h3><ul className="divide-y divide-line">{l.map(row)}</ul></div>))
              : <p className="muted mt-2 text-sm">Nothing open. Add a task, or enjoy the calm.</p>}
            {mine.some((t) => t.status === "done") ? <details className="mt-4"><summary className="cursor-pointer text-sm text-slate-500">Done in the last 7 days ({mine.filter((t) => t.status === "done").length})</summary><ul className="divide-y divide-line">{mine.filter((t) => t.status === "done").map(row)}</ul></details> : null}
          </section>
          {others.length ? <section className="card">
            <h2 className="font-bold text-navy">{proj ? "Everyone else's tasks in this project" : isAdmin ? "Everyone else's tasks" : reports.length ? "Tasks you gave and your team's" : "Tasks you gave and follow"}</h2>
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

// A department head's own department (or departments), as Operations sees it.
function MyDepartment({ heads, pick, here }: { heads: { id: string; name: string }[]; pick?: string; here: string }) {
  const d = heads.find((h) => h.id === pick) ?? heads[0];
  return <>
    {heads.length > 1 ? <nav className="mb-4 flex flex-wrap gap-2 text-sm">{heads.map((h) => <Link key={h.id} href={`${here}?tab=department&day=${h.id}`} className={`rounded-full px-3 py-1.5 font-semibold ${h.id === d.id ? "bg-brand text-white" : "bg-white text-navy ring-1 ring-line"}`}>{h.name}</Link>)}</nav> : null}
    <DeptWorkspace id={d.id} back={`${here}?tab=department${heads.length > 1 ? `&day=${d.id}` : ""}`} ops={false} work={here} />
  </>;
}
