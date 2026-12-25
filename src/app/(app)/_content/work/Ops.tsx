import Link from "next/link";
import EmailSettings from "../EmailSettings";
import type { requireStaff } from "@/lib/auth";
import type { createClient } from "@/lib/supabase/server";
import type { createAdminClient } from "@/lib/supabase/admin";
import { addDays, isDay, istTime, niceDay } from "@/lib/hr";
import { meetingInput, meetingWhen, TASK_STATUS, type TaskStatus } from "@/lib/work";
import { addActionItem, cancelMeeting, commentReport, deleteProject, markAllRead, saveMeeting, saveNotes, saveProject, saveReport } from "@/app/actions/work";
import { when } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import type { Tables } from "@/lib/database.types";
import { leadNo } from "@/lib/stages";
import { has } from "@/lib/roles";

export type Ctx = {
  me: string; profile: Awaited<ReturnType<typeof requireStaff>>["profile"]; role: string; isAdmin: boolean; reports: string[];
  team: { id: string; full_name: string; email: string | null; role: string }[]; name: (id: string | null) => string;
  here: string; today: string; sb: Awaited<ReturnType<typeof createClient>>; db: ReturnType<typeof createAdminClient>;
};
const H = "font-bold text-navy";
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="block"><span className="label">{label}</span>{children}</label>;

// ---------- my daily report ----------
export async function Reports({ c, day }: { c: Ctx; day?: string }) {
  const { me, here, today, sb, name } = c;
  const days = [0, 1, 2, 3].map((n) => addDays(today, -n)), d = day && days.includes(day) ? day : today;
  const { data } = await sb.from("daily_reports").select("*").eq("user_id", me).gte("day", addDays(today, -30)).order("day", { ascending: false });
  const cur = (data ?? []).find((r) => r.day === d);
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <section className="card">
        <h2 className={H}>Report for {d === today ? "today" : niceDay(d)}{cur ? <span className="ml-2 pill bg-emerald-50 text-emerald-700">Sent</span> : null}</h2>
        <p className="mt-1 flex flex-wrap gap-3 text-sm">{days.map((x) => <Link key={x} href={`${here}?tab=reports&day=${x}`} className={x === d ? "font-semibold text-navy" : "text-brand-600 underline"}>{x === today ? "Today" : niceDay(x)}</Link>)}</p>
        <form action={saveReport} className="mt-4 space-y-3">
          <input type="hidden" name="day" value={d} />
          <Field label="What I got done"><textarea className="input min-h-24" name="done" required maxLength={4000} defaultValue={cur?.done} placeholder="e.g. Called 14 leads, 3 interested. Sent fee details to 2." /></Field>
          <Field label="Still working on (optional)"><textarea className="input min-h-16" name="doing" maxLength={4000} defaultValue={cur?.doing ?? ""} /></Field>
          <Field label="Stuck on or need help with (optional)"><textarea className="input min-h-16" name="blockers" maxLength={2000} defaultValue={cur?.blockers ?? ""} /></Field>
          <Field label="Plan for tomorrow (optional)"><textarea className="input min-h-16" name="tomorrow" maxLength={2000} defaultValue={cur?.tomorrow ?? ""} /></Field>
          <button className="btn">{cur ? "Update report" : "Send report"}</button>
          <p className="muted text-xs">Your managers can read it and comment. You can change it for 3 days.</p>
        </form>
      </section>
      <section className="card self-start">
        <h2 className={H}>Your last 30 days</h2>
        {data?.length ? <ul className="mt-2 divide-y divide-line">{data.map((r) => <li key={r.day} className="py-2 text-sm">
          <Link href={`${here}?tab=reports&day=${r.day}`} className="font-semibold text-navy">{niceDay(r.day)}</Link>
          <p className="line-clamp-2 whitespace-pre-line text-slate-600">{r.done}</p>
          {r.comment ? <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-amber-900"><b>{name(r.comment_by)}:</b> {r.comment}</p> : null}
        </li>)}</ul> : <p className="muted mt-2 text-sm">No reports yet.</p>}
      </section>
    </div>
  );
}

// ---------- team: who's in, reports, task load (managers: everyone under them; admins: all staff) ----------
export async function Team({ c, day }: { c: Ctx; day?: string }) {
  const { me, isAdmin, reports, team, name, here, today, db } = c;
  const d = isDay(day) && day <= today ? day : today;
  const all = isAdmin || has(c.profile, "operations"); // the whole team; others see who reports to them (read with the service key: the list is ours)
  const people = team.filter((p) => p.id !== me && (all ? p.role !== "admin" : reports.includes(p.id))), ids = people.map((p) => p.id);
  if (!ids.length) return <p className="card muted">No one works under you yet.</p>;
  const [{ data: reps }, { data: att }, { data: leave }, { data: tasks }] = await Promise.all([
    db.from("daily_reports").select("*").eq("day", d).in("user_id", ids),
    db.from("staff_attendance").select("user_id, check_in, wfh").eq("day", d).in("user_id", ids),
    db.from("leave_requests").select("user_id, kind").eq("status", "approved").lte("from_day", d).gte("to_day", d).in("user_id", ids),
    db.from("tasks").select("assignee_id, status, due_on, done_at").in("assignee_id", ids).or(`status.neq.done,done_at.gte.${addDays(today, -7)}`),
  ]);
  const rep = (id: string) => (reps ?? []).find((r) => r.user_id === id);
  const presence = (id: string) => {
    const a = (att ?? []).find((x) => x.user_id === id), l = (leave ?? []).find((x) => x.user_id === id);
    return a?.check_in ? `In ${istTime(a.check_in)}${a.wfh ? " · WFH" : ""}` : l ? (l.kind === "wfh" ? "Working from home" : "On leave") : "Not checked in";
  };
  const load = (id: string) => {
    const l = (tasks ?? []).filter((t) => t.assignee_id === id), open = l.filter((t) => t.status !== "done");
    return { open: open.length, overdue: open.filter((t) => t.due_on && t.due_on < today).length, done: l.length - open.length };
  };
  const sent = people.filter((p) => rep(p.id));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <Link href={`${here}?tab=team&day=${addDays(d, -1)}`} className="btn-ghost !h-9">← Day before</Link>
        <form method="get" action={here} className="flex items-center gap-2"><input type="hidden" name="tab" value="team" /><input className="input !h-9" type="date" name="day" defaultValue={d} max={today} aria-label="Day" /><button className="btn-ghost !h-9">Show</button></form>
        {d < today ? <Link href={`${here}?tab=team&day=${addDays(d, 1)}`} className="btn-ghost !h-9">Day after →</Link> : null}
        <span className="text-slate-500">{niceDay(d)} · {sent.length} of {people.length} sent a report</span>
      </div>
      <section className="card mb-6 overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-2">Person</th><th>Attendance</th><th>Report</th><th>Open tasks</th><th>Overdue</th><th>Done (7 days)</th></tr></thead>
          <tbody className="divide-y divide-line">{people.map((p) => { const t = load(p.id), r = rep(p.id); return (
            <tr key={p.id}><td className="py-2 font-semibold text-navy">{p.full_name || p.email}</td><td className="text-slate-600">{presence(p.id)}</td>
              <td>{r ? <a href={`#report-${p.id}`} className="text-emerald-700 underline">Sent</a> : <span className="text-slate-400">Not yet</span>}</td>
              <td>{t.open}</td><td className={t.overdue ? "font-semibold text-red-700" : ""}>{t.overdue}</td><td>{t.done}</td></tr>); })}</tbody>
        </table>
        <p className="muted mt-2 text-xs">Their tasks are on the Tasks tab, under {isAdmin ? "everyone else's tasks" : "your team's"}.</p>
      </section>
      <div className="space-y-4">{sent.map((p) => { const r = rep(p.id)!; return (
        <section key={p.id} id={`report-${p.id}`} className="card scroll-mt-6">
          <h3 className={H}>{p.full_name || p.email} <span className="text-xs font-normal text-slate-500">· {when(r.updated_at)}</span></h3>
          <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">{([["Got done", r.done], ["Working on", r.doing], ["Stuck on", r.blockers], ["Tomorrow", r.tomorrow]] as const).filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className={k === "Stuck on" ? "rounded-lg bg-red-50 p-2" : ""}><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{k}</dt><dd className="whitespace-pre-line">{v}</dd></div>))}</dl>
          <form action={commentReport} className="mt-3 flex flex-wrap items-end gap-2"><input type="hidden" name="user_id" value={p.id} /><input type="hidden" name="day" value={d} />
            <label className="block min-w-64 flex-1"><span className="label">Your comment{r.comment_by && r.comment_by !== me ? ` (last by ${name(r.comment_by)})` : ""}</span><input className="input" name="comment" maxLength={2000} defaultValue={r.comment ?? ""} /></label>
            <button className="btn-ghost">Save comment</button></form>
        </section>); })}
        {people.length > sent.length ? <p className="muted text-sm">No report yet from {people.filter((p) => !rep(p.id)).map((p) => p.full_name || p.email).join(", ")}.</p> : null}
      </div>
    </>
  );
}

// ---------- meetings ----------
export async function Meetings({ c }: { c: Ctx }) {
  const { me, isAdmin, team, name, sb } = c;
  const { data: ms } = await sb.from("meetings").select("*").gte("starts_at", new Date(Date.now() - 30 * 864e5).toISOString()).order("starts_at");
  const ids = (ms ?? []).map((m) => m.id);
  const [{ data: mp }, { data: items }] = ids.length ? await Promise.all([
    sb.from("meeting_people").select("*").in("meeting_id", ids),
    sb.from("tasks").select("id, title, assignee_id, status, due_on, meeting_id").in("meeting_id", ids).order("created_at"),
  ]) : [{ data: [] }, { data: [] }];
  const ppl = (id: string) => (mp ?? []).filter((x) => x.meeting_id === id).map((x) => x.user_id);
  // meetings with a lead are set up from the lead's page (no colleagues to invite); RLS shows the lead only to whoever may open it
  const leadIds = [...new Set((ms ?? []).map((m) => m.enquiry_id).filter((x): x is string => !!x))];
  const { data: leads } = leadIds.length ? await sb.from("enquiries").select("id, name, lead_no").in("id", leadIds) : { data: [] };
  const mine = (ms ?? []).filter((m) => m.created_by === me || ppl(m.id).includes(me)); // admins can open any, but list only their own
  const upcoming = mine.filter((m) => Date.parse(m.starts_at) + m.minutes * 60e3 > Date.now()), past = mine.filter((m) => !upcoming.includes(m)).reverse();
  const form = (m?: Tables<"meetings">) => {
    const invited = m ? ppl(m.id) : [], organiser = m?.created_by ?? me;
    return (
      <form action={saveMeeting} className="space-y-3">
        {m ? <input type="hidden" name="id" value={m.id} /> : null}
        <Field label="Meeting"><input className="input" name="title" required maxLength={200} defaultValue={m?.title} placeholder="e.g. Weekly sales review" /></Field>
        <div className="grid grid-cols-[1fr_7rem] gap-3">
          <Field label="Starts"><input className="input" type="datetime-local" name="starts_at" required defaultValue={m ? meetingInput(m.starts_at) : ""} /></Field>
          <Field label="Length"><select className="input" name="minutes" defaultValue={String(m?.minutes ?? 30)}>{[15, 30, 45, 60, 90, 120, 180].map((n) => <option key={n} value={n}>{n < 60 ? `${n} min` : `${n / 60} h`.replace(".5", "½")}</option>)}</select></Field>
        </div>
        <Field label="Where (room or video link)"><input className="input" name="place" maxLength={500} defaultValue={m?.place ?? ""} placeholder="e.g. Conference room or https://meet.google.com/…" /></Field>
        <Field label="Agenda (optional)"><textarea className="input min-h-16" name="agenda" maxLength={4000} defaultValue={m?.agenda ?? ""} /></Field>
        <fieldset><legend className="label">People</legend>
          <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-line p-2 text-sm">{team.filter((p) => p.id !== organiser).map((p) => (
            <label key={p.id} className="flex items-center gap-2"><input type="checkbox" name="people" value={p.id} defaultChecked={invited.includes(p.id)} />{p.full_name || p.email}</label>))}</div></fieldset>
        <button className="btn">{m ? "Save meeting" : "Set up meeting"}</button>
        <p className="muted text-xs">{m ? "People you add, or everyone if you change the time or place, get an email." : "Everyone you invite gets an email."}</p>
      </form>
    );
  };
  const card = (m: Tables<"meetings">, isPast: boolean) => {
    const people = ppl(m.id), runs = isAdmin || m.created_by === me, canNote = runs || people.includes(me);
    const its = (items ?? []).filter((t) => t.meeting_id === m.id);
    return (
      <li key={m.id} id={`meeting-${m.id}`} className="card scroll-mt-6">
        <h3 className={H}>{m.title}</h3>
        <p className="text-sm text-slate-600">{meetingWhen(m.starts_at)} · {m.minutes} min{m.place ? <> · {/^https?:\/\//.test(m.place) ? <a href={m.place} target="_blank" rel="noopener noreferrer" className="text-brand-600 underline">Join link</a> : m.place}</> : null}</p>
        <p className="text-xs text-slate-500">Set up by {m.created_by === me ? "you" : name(m.created_by)}{m.enquiry_id ? null : <> · with {people.map((id) => (id === me ? "you" : name(id))).join(", ") || "no one"}</>}</p>
        {m.enquiry_id ? (() => { const l = (leads ?? []).find((x) => x.id === m.enquiry_id); return <p className="text-sm">With lead {l ? <a className="font-semibold text-brand-600 underline" href={`${c.role === "admin" ? "/admin" : "/sales"}/enquiries/${l.id}`}>{l.name} · {leadNo(l.lead_no)}</a> : "(no longer yours)"}</p>; })() : null}
        {m.agenda ? <p className="mt-2 whitespace-pre-line text-sm"><b>Agenda:</b> {m.agenda}</p> : null}
        <details className="mt-2" open={isPast && canNote && !m.notes}>
          <summary className="cursor-pointer text-sm text-slate-500">{["Notes", its.length ? `${its.length} action item${its.length === 1 ? "" : "s"}` : "Action items", runs ? "Edit" : null].filter(Boolean).join(" · ")}</summary>
          <div className="mt-3 space-y-4">
            {canNote ? <form action={saveNotes} className="space-y-2"><input type="hidden" name="id" value={m.id} />
              <Field label="Notes"><textarea className="input min-h-24" name="notes" maxLength={8000} defaultValue={m.notes ?? ""} placeholder="What was discussed and decided" /></Field>
              <button className="btn-ghost !h-9">Save notes</button></form>
              : m.notes ? <p className="whitespace-pre-line text-sm">{m.notes}</p> : null}
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Action items</h4>
              {its.length ? <ul className="mt-1 divide-y divide-line text-sm">{its.map((t) => <li key={t.id} className="flex flex-wrap gap-x-3 py-1.5">
                <span className={t.status === "done" ? "text-slate-400 line-through" : "font-semibold"}>{t.title}</span><span className="text-slate-500">{t.assignee_id === me ? "you" : name(t.assignee_id)}</span>
                <span className="text-slate-500">{TASK_STATUS[t.status as TaskStatus]}{t.due_on ? ` · due ${niceDay(t.due_on)}` : ""}</span></li>)}</ul> : <p className="muted text-sm">None yet.</p>}
              {runs ? <form action={addActionItem} className="mt-2 flex flex-wrap items-end gap-2"><input type="hidden" name="meeting_id" value={m.id} />
                <label className="block min-w-48 flex-1"><span className="label">New action item</span><input className="input !h-9" name="title" required maxLength={200} /></label>
                <label className="block"><span className="label">For</span><select className="input !h-9" name="assignee_id">{[m.created_by, ...people].filter((x): x is string => !!x).map((id) => <option key={id} value={id}>{id === me ? "Myself" : name(id)}</option>)}</select></label>
                <label className="block"><span className="label">Due</span><input className="input !h-9" type="date" name="due_on" /></label>
                <button className="btn-ghost !h-9">Add</button></form> : null}
              <p className="muted mt-1 text-xs">Action items become tasks for that person, on their Tasks tab.</p>
            </div>
            {runs ? <div className="space-y-3 border-t border-line pt-3">{m.enquiry_id ? null : form(m)}
              <form action={cancelMeeting}><input type="hidden" name="id" value={m.id} /><Confirm message={`Cancel “${m.title}”?${isPast ? "" : " Everyone gets an email."}`} className="text-sm text-red-600 underline">{isPast ? "Delete meeting" : "Cancel meeting"}</Confirm></form></div> : null}
          </div>
        </details>
      </li>
    );
  };
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="space-y-6">
        <section><h2 className={`${H} mb-2`}>Coming up</h2>{upcoming.length ? <ul className="space-y-3">{upcoming.map((m) => card(m, false))}</ul> : <p className="card muted text-sm">No meetings coming up.</p>}</section>
        {past.length ? <section><h2 className={`${H} mb-2`}>Last 30 days</h2><ul className="space-y-3">{past.map((m) => card(m, true))}</ul></section> : null}
      </div>
      <section className="card self-start xl:sticky xl:top-6"><h2 className={`${H} mb-3`}>Set up a meeting</h2>{form()}</section>
    </div>
  );
}

// ---------- projects ----------
export async function Projects({ c }: { c: Ctx }) {
  const { me, isAdmin, team, name, here, today, sb, db } = c;
  const { data: ps } = await sb.from("projects").select("*").order("due_on", { ascending: true, nullsFirst: false }).order("name");
  const ids = (ps ?? []).map((p) => p.id);
  const { data: ts } = ids.length ? await db.from("tasks").select("project_id, status, due_on").in("project_id", ids) : { data: [] }; // counts only
  const count = (id: string) => {
    const l = (ts ?? []).filter((t) => t.project_id === id), done = l.filter((t) => t.status === "done").length;
    return { all: l.length, done, overdue: l.filter((t) => t.status !== "done" && t.due_on && t.due_on < today).length };
  };
  const form = (p?: Tables<"projects">) => (
    <form action={saveProject} className="space-y-3">
      {p ? <input type="hidden" name="id" value={p.id} /> : null}
      <Field label="Project"><input className="input" name="name" required maxLength={120} defaultValue={p?.name} placeholder="e.g. Launch Data Science course" /></Field>
      <Field label="Details (optional)"><textarea className="input min-h-16" name="details" maxLength={4000} defaultValue={p?.details ?? ""} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Owner"><select className="input" name="owner_id" defaultValue={p?.owner_id ?? me}>{team.map((x) => <option key={x.id} value={x.id}>{x.id === me ? "Me" : x.full_name || x.email}</option>)}</select></Field>
        <Field label="Due (optional)"><input className="input" type="date" name="due_on" defaultValue={p?.due_on ?? ""} /></Field>
      </div>
      {p ? <Field label="Status"><select className="input" name="status" defaultValue={p.status}><option value="active">Active</option><option value="done">Finished</option></select></Field> : null}
      <button className="btn">{p ? "Save project" : "Add project"}</button>
    </form>
  );
  const card = (p: Tables<"projects">) => {
    const n = count(p.id), canEdit = isAdmin || p.created_by === me || p.owner_id === me;
    return (
      <li key={p.id} className="card">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <Link href={`${here}?project=${p.id}`} className={`${H} hover:underline`}>{p.name}</Link>
          <span className="text-xs text-slate-500">Owner {p.owner_id === me ? "you" : name(p.owner_id)}{p.due_on ? <> · <span className={p.status === "active" && p.due_on < today ? "font-semibold text-red-700" : ""}>due {niceDay(p.due_on)}</span></> : null}</span>
        </div>
        {p.details ? <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{p.details}</p> : null}
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-mist" role="progressbar" aria-label={`${p.name} progress`} aria-valuenow={n.done} aria-valuemax={n.all || 1}><div className="h-full bg-emerald-500" style={{ width: `${n.all ? (n.done / n.all) * 100 : 0}%` }} /></div>
        <p className="mt-1 text-xs text-slate-500">{n.done} of {n.all} task{n.all === 1 ? "" : "s"} done{n.overdue ? <> · <span className="font-semibold text-red-700">{n.overdue} overdue</span></> : null} · <Link href={`${here}?project=${p.id}`} className="text-brand-600 underline">Open tasks</Link></p>
        {canEdit ? <details className="mt-2"><summary className="cursor-pointer text-xs text-slate-500">Edit</summary><div className="mt-2 space-y-3">{form(p)}
          {isAdmin || p.created_by === me ? <form action={deleteProject}><input type="hidden" name="id" value={p.id} /><Confirm message={`Delete “${p.name}”? Its tasks are kept.`} className="text-sm text-red-600 underline">Delete project</Confirm></form> : null}</div></details> : null}
      </li>
    );
  };
  const active = (ps ?? []).filter((p) => p.status === "active"), done = (ps ?? []).filter((p) => p.status === "done");
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="space-y-6">
        {active.length ? <ul className="space-y-3">{active.map(card)}</ul> : <p className="card muted text-sm">No projects yet. A project groups tasks: a course launch, a campaign, a website change.</p>}
        {done.length ? <details><summary className="cursor-pointer text-sm text-slate-500">Finished ({done.length})</summary><ul className="mt-3 space-y-3">{done.map(card)}</ul></details> : null}
      </div>
      <section className="card self-start xl:sticky xl:top-6"><h2 className={`${H} mb-3`}>New project</h2>{form()}<p className="muted mt-3 text-xs">Anyone on the team can see projects. Add tasks to one from the Tasks tab.</p></section>
    </div>
  );
}

// ---------- notifications (opening one goes through /n/<id>, which marks it read) ----------
export async function Alerts({ c, unread }: { c: Ctx; unread: number }) {
  const { data } = await c.sb.from("notifications").select("*").order("created_at", { ascending: false }).limit(60);
  return (
    <>
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={H}>Notifications{unread ? <span className="ml-2 text-sm font-normal text-slate-500">{unread} unread</span> : null}</h2>
        {unread ? <form action={markAllRead}><button className="btn-ghost !h-9 text-sm">Mark all as read</button></form> : null}
      </div>
      {data?.length ? <ul className="mt-2 divide-y divide-line">{data.map((n) => (
        <li key={n.id}><a href={`/n/${n.id}`} className="flex gap-3 rounded-lg px-2 py-3 hover:bg-mist">
          <span className={`mt-2 size-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-brand-600"}`} aria-label={n.read_at ? undefined : "Unread"} />
          <span className="min-w-0"><span className={`block ${n.read_at ? "text-slate-600" : "font-semibold text-navy"}`}>{n.title}</span>
            {n.body && n.body !== n.title ? <span className="block line-clamp-2 text-sm text-slate-500">{n.body}</span> : null}
            <span className="text-xs text-slate-400">{when(n.created_at)}</span></span>
        </a></li>))}</ul> : <p className="muted mt-2 text-sm">Nothing yet. New leads, tasks, comments, meetings, leave and daily alerts show up here.</p>}
      <p className="muted mt-3 text-xs">Notifications are kept for 60 days.</p>
    </section>
    <div className="mt-6"><EmailSettings p={c.profile} back={`${c.here}?tab=alerts`} /></div>
    </>
  );
}
