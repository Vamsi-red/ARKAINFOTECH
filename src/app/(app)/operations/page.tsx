import type { Metadata } from "next";
import { requireOps } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { addDays, niceDay } from "@/lib/hr";
import { teamToday } from "@/lib/ops-day";
import { automation } from "@/lib/rules";
import { dayLabel } from "@/lib/periods";
import { PageTitle, Stat } from "@/components/app/ui";

export const metadata: Metadata = { title: "Operations" };
const names = (xs: { name: string }[], n = 6) => xs.slice(0, n).map((x) => x.name).join(", ") + (xs.length > n ? ` and ${xs.length - n} more` : "");

// The team's day at a glance, what needs Operations now, and each department today.
export default async function OpsDashboard() {
  const { profile } = await requireOps();
  const today = todayIST(), db = createAdminClient(); // role checked above
  const rules = await automation();
  const [{ rows, depts, working, started }, { data: issues }, { data: buys }, { data: renew }] = await Promise.all([
    teamToday(today),
    db.from("issues").select("id, raised_by, priority, status, assignee_id").neq("status", "resolved"),
    db.from("purchase_requests").select("id, status, decided_at, requested_by").or("status.eq.requested,and(status.eq.approved,expense_id.is.null)"),
    db.from("renewals").select("name, due_on").lte("due_on", addDays(today, rules.renewals.n)).order("due_on"),
  ]);
  const inToday = rows.filter((r) => r.status === "in" || r.status === "wfh"), away = rows.filter((r) => r.status === "leave"), out = rows.filter((r) => r.status === "out");
  const stuck = rows.filter((r) => r.blockers), late = rows.filter((r) => r.overdue);
  const open = issues ?? [], unassigned = open.filter((i) => !i.assignee_id), urgent = open.filter((i) => i.priority === "high");
  const toApprove = (buys ?? []).filter((p) => p.status === "requested" && p.requested_by !== profile.id);
  const waitingAccounts = (buys ?? []).filter((p) => p.status === "approved" && p.decided_at && p.decided_at.slice(0, 10) <= addDays(today, -3));
  const renLate = (renew ?? []).filter((r) => r.due_on < today), renSoon = (renew ?? []).filter((r) => r.due_on >= today);
  const attention: [number, string, string, string?][] = [
    [urgent.length, "urgent issue" + (urgent.length === 1 ? "" : "s") + " open", "/operations/issues"],
    [unassigned.length, `issue${unassigned.length === 1 ? "" : "s"} nobody is on yet`, "/operations/issues"],
    [toApprove.length, `purchase request${toApprove.length === 1 ? "" : "s"} to approve`, "/operations/purchases"],
    [waitingAccounts.length, `approved purchase${waitingAccounts.length === 1 ? "" : "s"} still not bought after 3 days`, "/operations/purchases?tab=to_buy", "Accounts has them"],
    [renLate.length, `renewal${renLate.length === 1 ? "" : "s"} overdue`, "/operations/renewals", renLate.map((r) => r.name).slice(0, 4).join(", ")],
    [renSoon.length, `renewal${renSoon.length === 1 ? "" : "s"} due in the next ${rules.renewals.n} days`, "/operations/renewals", renSoon.map((r) => `${r.name} (${dayLabel(r.due_on)})`).slice(0, 4).join(", ")],
    [stuck.length, `${stuck.length === 1 ? "person is" : "people are"} stuck in today's report`, "/operations/work?tab=team", names(stuck)],
    [late.length, `${late.length === 1 ? "person has" : "people have"} overdue tasks (${late.reduce((a, r) => a + r.overdue, 0)} in all)`, "/operations/work?tab=team", names(late.sort((a, b) => b.overdue - a.overdue))],
    [started ? out.length : 0, `not checked in yet`, "/operations/work?tab=team", names(out)],
  ];
  const by = (id: string | null) => rows.filter((r) => r.dept === id);
  const raisedIn = (id: string | null) => open.filter((i) => rows.find((r) => r.id === i.raised_by)?.dept === id).length;
  const groups = [...depts.map((d) => ({ id: d.id, name: d.name, head: rows.find((r) => r.id === d.head_id)?.name ?? null })), { id: null, name: "No department", head: null }].filter((g) => g.id || by(null).length);
  return (
    <>
      <PageTitle title="Operations" sub={`${niceDay(today)}${working ? "" : " · not a working day"}. The team's day, what needs you, and each department.`} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="In today" value={`${inToday.length} / ${rows.length}`} hint={`${rows.filter((r) => r.status === "wfh").length} working from home`} />
        <Stat label="On leave" value={away.length} hint={away.length ? names(away, 3) : "nobody"} />
        <Stat label="Not in yet" value={out.length} hint={started ? "after the office start time" : working ? "office hasn't started" : "day off"} />
        <Stat label="Daily reports" value={`${rows.filter((r) => r.report).length} / ${rows.length}`} hint="sent today" />
      </div>
      <section className="card mb-6"><h2 className="font-bold text-navy">Needs attention</h2>
        {attention.some(([n]) => n) ? <ul className="mt-2 space-y-2 text-sm">{attention.filter(([n]) => n).map(([n, l, href, more]) => (
          <li key={l}><a className="text-brand-600 underline" href={href}><b>{n}</b> {l}</a>{more ? <span className="muted"> · {more}</span> : null}</li>))}</ul>
          : <p className="muted mt-2 text-sm">Nothing right now.</p>}
      </section>
      <section className="card overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">Departments today</h2>
        <table className="table mt-2"><thead><tr><th>Department</th><th>People</th><th>In</th><th>On leave</th><th>Reports sent</th><th>Overdue tasks</th><th>Open issues</th></tr></thead>
          <tbody>{groups.map((g) => { const p = by(g.id); return (
            <tr key={g.name}><td>{g.id ? <a className="font-semibold text-navy underline" href={`/operations/departments/${g.id}`}>{g.name}</a> : <b>{g.name}</b>}<p className="muted text-xs">{g.id ? g.head ? `Head: ${g.head}` : "No head set" : "Set in HR"}</p></td>
              <td>{p.length}</td><td>{p.filter((r) => r.status === "in" || r.status === "wfh").length}</td><td>{p.filter((r) => r.status === "leave").length}</td>
              <td>{p.filter((r) => r.report).length}</td><td className={p.some((r) => r.overdue) ? "font-semibold text-red-600" : undefined}>{p.reduce((a, r) => a + r.overdue, 0)}</td><td>{raisedIn(g.id)}</td></tr>); })}</tbody></table>
        <p className="muted px-5 pb-5 text-xs">Admins aren&apos;t counted, as in HR. Open issues = raised by the department&apos;s people.</p>
      </section>
    </>
  );
}
