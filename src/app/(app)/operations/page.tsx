import type { Metadata } from "next";
import Link from "next/link";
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

// What needs Operations now, next to the team's day; then the numbers and each department today.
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
  // what Operations has to act on, most urgent first; only the ones with something waiting show
  const todo: [number, string, string, string, string?][] = [
    [urgent.length, "urgent issue open", "urgent issues open", "/operations/issues"],
    [unassigned.length, "issue nobody is on yet", "issues nobody is on yet", "/operations/issues"],
    [toApprove.length, "purchase request to approve", "purchase requests to approve", "/operations/purchases"],
    [renLate.length, "renewal overdue", "renewals overdue", "/operations/renewals", renLate.map((r) => r.name).slice(0, 3).join(", ")],
    [waitingAccounts.length, "approved purchase not bought after 3 days", "approved purchases not bought after 3 days", "/operations/purchases?tab=to_buy", "Accounts has them"],
    [renSoon.length, `renewal due in the next ${rules.renewals.n} days`, `renewals due in the next ${rules.renewals.n} days`, "/operations/renewals", renSoon.map((r) => `${r.name} (${dayLabel(r.due_on)})`).slice(0, 3).join(", ")],
  ];
  const due = todo.filter(([n]) => n > 0), missing = started ? out : [];
  const by = (id: string | null) => rows.filter((r) => r.dept === id);
  const raisedIn = (id: string | null) => open.filter((i) => rows.find((r) => r.id === i.raised_by)?.dept === id).length;
  const groups = [...depts.map((d) => ({ id: d.id, name: d.name, head: rows.find((r) => r.id === d.head_id)?.name ?? null })), { id: null, name: "No department", head: null }].filter((g) => g.id || by(null).length);
  return (
    <>
      <PageTitle title="Operations" sub={`${niceDay(today)}${working ? "" : " · not a working day"}`} />
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-bold text-navy">Needs you</h2>
          {due.length ? <ul className="mt-2 divide-y divide-line">{due.map(([n, one, many, href, hint]) => (
            <li key={one}><Link href={href} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-brand-600">
              <span><b className="text-navy">{n}</b> {n === 1 ? one : many}{hint ? <span className="muted"> · {hint}</span> : null}</span><span className="text-brand-600">Open</span></Link></li>))}</ul>
            : <p className="muted mt-2 text-sm">Nothing waiting for you. All clear.</p>}
        </section>
        <section className="card">
          <h2 className="font-bold text-navy">The team today</h2>
          {!working ? <p className="muted mt-2 text-sm">Today isn&apos;t a working day.</p> : <ul className="mt-2 space-y-2 text-sm">
            <li><b className="text-navy">Not checked in yet{missing.length ? ` (${missing.length})` : ""}:</b> {missing.length ? names(missing, 8) : started ? "everyone is in or on leave" : "the office hasn't started"}</li>
            <li><b className="text-navy">Stuck in today&apos;s report{stuck.length ? ` (${stuck.length})` : ""}:</b> {stuck.length ? names(stuck) : "nobody"}</li>
            <li><b className="text-navy">Overdue tasks{late.length ? ` (${late.reduce((a, r) => a + r.overdue, 0)})` : ""}:</b> {late.length ? names(late.sort((a, b) => b.overdue - a.overdue)) : "none"}</li>
          </ul>}
          <p className="mt-3 text-sm"><Link href="/operations/work?tab=team" className="text-brand-600 underline">Everyone&apos;s day</Link></p>
        </section>
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="In today" value={`${inToday.length} / ${rows.length}`} hint={`${rows.filter((r) => r.status === "wfh").length} working from home`} />
        <Stat label="On leave" value={away.length} hint={away.length ? names(away, 3) : "nobody"} />
        <Stat label="Open issues" value={<Link href="/operations/issues" className="hover:underline">{open.length}</Link>} hint={`${urgent.length} urgent · ${unassigned.length} with nobody on them`} />
        <Stat label="Daily reports" value={`${rows.filter((r) => r.report).length} / ${rows.length}`} hint="sent today" />
      </div>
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
