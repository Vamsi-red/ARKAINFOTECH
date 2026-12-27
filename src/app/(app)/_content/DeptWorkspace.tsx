import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { attendanceMonth, istTime, niceDay } from "@/lib/hr";
import { monthLabel } from "@/lib/accounts";
import { ROLE_LABEL } from "@/lib/org";
import { STATUS_LABEL, teamToday } from "@/lib/ops-day";
import { ISSUE_AREA, ISSUE_STATUS, PURCHASE_STATE, purchaseState, type IssueArea } from "@/lib/ops";
import { DocForm, DocList } from "./Docs";
import { PageTitle, Stat, day as dayOf, paise } from "@/components/app/ui";

// One department's workspace: its people today and this month, projects they own, its documents, purchases and issues.
// Operations and admins open any (Operations → Departments); a department head sees their own in My Work → My department.
// The caller checks who may see it; everything here is read with the service key for that one department.
export async function DeptWorkspace({ id, back, ops, work }: { id: string; back: string; ops: boolean; work: string }) {
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const today = todayIST(), month = today.slice(0, 7), db = createAdminClient(); // role checked above
  const [{ data: dept }, { data: depts }, day, monthRows] = await Promise.all([
    db.from("departments").select("id, name, head_id, profiles!departments_head_id_fkey(full_name, email)").eq("id", id).maybeSingle(),
    db.from("departments").select("id, name").order("sort_order"), teamToday(today), attendanceMonth(month),
  ]);
  if (!dept) notFound();
  const people = day.rows.filter((r) => r.dept === id), ids = people.map((p) => p.id);
  const [{ data: projects }, { data: issues }, { data: buys }, { data: docs }] = await Promise.all([
    ids.length ? db.from("projects").select("id, name, due_on, owner_id").eq("status", "active").in("owner_id", ids).order("due_on") : Promise.resolve({ data: [] }),
    ids.length ? db.from("issues").select("*").in("raised_by", ids).order("created_at", { ascending: false }).limit(20) : Promise.resolve({ data: [] }),
    db.from("purchase_requests").select("*").eq("department_id", id).order("created_at", { ascending: false }).limit(20),
    db.from("documents").select("*").eq("department_id", id).order("title"),
  ]);
  const mon = (pid: string) => monthRows.find((r) => r.id === pid);
  const nm = (pid: string | null) => people.find((p) => p.id === pid)?.name ?? "someone";
  return (
    <>
      {ops ? <p className="mb-2 text-sm"><a className="font-semibold text-brand-600 underline" href="/operations/departments">← Departments</a></p> : null}
      {ops ? <PageTitle title={dept.name} sub={`${dept.profiles ? `Head: ${dept.profiles.full_name || dept.profiles.email}` : "No head set (Admin → Org chart)"} · ${people.length} ${people.length === 1 ? "person" : "people"}`} /> : <h2 className="mb-4 text-lg font-bold text-navy">{dept.name}</h2>}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="In today" value={`${people.filter((p) => p.status === "in" || p.status === "wfh").length} / ${people.length}`} hint={`${people.filter((p) => p.status === "leave").length} on leave`} />
        <Stat label="Reports today" value={`${people.filter((p) => p.report).length} / ${people.length}`} hint={`${people.filter((p) => p.blockers).length} stuck`} />
        <Stat label="Open tasks" value={people.reduce((a, p) => a + p.open, 0)} hint={`${people.reduce((a, p) => a + p.overdue, 0)} overdue`} />
        <Stat label={`Absent days · ${monthLabel(month)}`} value={ids.reduce((a, pid) => a + (mon(pid)?.absent ?? 0), 0)} hint={`${ids.reduce((a, pid) => a + (mon(pid)?.late ?? 0), 0)} late`} />
      </div>
      <section className="card mb-6 overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">People · {niceDay(today)}</h2>
        {people.length ? <table className="table mt-2"><thead><tr><th>Person</th><th>Today</th><th>Report</th><th>Open</th><th>Overdue</th><th>{monthLabel(month)}: present · late · absent</th></tr></thead>
          <tbody>{people.map((p) => { const m = mon(p.id); return <tr key={p.id} className="align-top"><td><p className="font-semibold">{p.name}</p><p className="muted text-xs">{p.designation ?? ROLE_LABEL[p.role] ?? p.role}</p></td>
            <td>{STATUS_LABEL[p.status]}{p.checkIn ? ` ${istTime(p.checkIn)}` : ""}</td>
            <td>{p.report ? p.blockers ? <span className="text-amber-800">Stuck: {p.blockers}</span> : <span className="text-emerald-700">Sent</span> : <span className="text-slate-400">Not yet</span>}</td>
            <td>{p.open}</td><td className={p.overdue ? "font-semibold text-red-600" : undefined}>{p.overdue}</td><td>{m ? `${m.present} · ${m.late} · ${m.absent}` : "-"}</td></tr>; })}</tbody></table>
          : <p className="muted p-5">Nobody in this department yet. Set people&apos;s departments in HR.</p>}
      </section>
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <section className="card"><h2 className="font-bold text-navy">Projects</h2>
          {projects?.length ? <ul className="mt-2 divide-y divide-line text-sm">{projects.map((p) => <li key={p.id} className="py-2"><a className="font-semibold text-navy underline" href={`${work}?project=${p.id}`}>{p.name}</a>
            <span className="muted"> · {nm(p.owner_id)}{p.due_on ? ` · due ${niceDay(p.due_on)}` : ""}</span></li>)}</ul> : <p className="muted mt-2 text-sm">No active projects owned by this department.</p>}
        </section>
        <section className="card"><h2 className="font-bold text-navy">Documents for {dept.name}</h2>
          <div className="mt-1"><DocList docs={docs ?? []} canEdit back={back} depts={depts ?? []} empty="None yet. Documents for the whole team are in My Work → Documents." /></div>
          <details className="mt-2"><summary className="cursor-pointer text-sm font-semibold text-brand-600">Add a document for {dept.name}</summary><DocForm back={back} depts={depts ?? []} dept={id} deptOnly={!ops} /></details>
        </section>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card"><h2 className="font-bold text-navy">Purchase requests</h2>
          {buys?.length ? <ul className="mt-2 divide-y divide-line text-sm">{buys.map((p) => { const s = PURCHASE_STATE[purchaseState(p)]; return <li key={p.id} className="py-2">
            <b>{p.quantity} × {p.item}</b> <span className={`pill ${s[1]}`}>{s[0]}</span><p className="muted text-xs">{nm(p.requested_by)} · {paise(p.estimate)} · {dayOf(p.created_at)}</p></li>; })}</ul>
            : <p className="muted mt-2 text-sm">None yet.</p>}
          {ops && buys?.some((p) => p.status === "requested") ? <p className="mt-2 text-sm"><a className="underline" href="/operations/purchases">Approve them in Purchases</a></p> : null}
        </section>
        <section className="card"><h2 className="font-bold text-navy">Issues they reported</h2>
          {issues?.length ? <ul className="mt-2 divide-y divide-line text-sm">{issues.map((i) => { const s = ISSUE_STATUS[i.status as keyof typeof ISSUE_STATUS]; return <li key={i.id} className="py-2">
            <b>{i.title}</b> <span className={`pill ${s[1]}`}>{s[0]}</span><p className="muted text-xs">{ISSUE_AREA[i.area as IssueArea]} · {nm(i.raised_by)} · {dayOf(i.created_at)}</p></li>; })}</ul>
            : <p className="muted mt-2 text-sm">None yet.</p>}
          {ops && issues?.some((i) => i.status !== "resolved") ? <p className="mt-2 text-sm"><a className="underline" href="/operations/issues">Work on them in Issues</a></p> : null}
        </section>
      </div>
    </>
  );
}
