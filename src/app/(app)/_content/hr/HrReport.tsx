import { createAdminClient } from "@/lib/supabase/admin";
import { monthLabel } from "@/lib/accounts";
import { todayIST } from "@/lib/enquiry-query";
import { addDays, EXIT_RATINGS, RATINGS, SOURCES, STAGES, type Stage } from "@/lib/hr";
import { peopleReport } from "@/lib/hr-report";
import { RUN_STATUS } from "@/lib/payroll";
import { Stat, Status, paise, Downloads } from "@/components/app/ui";

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "-");
const shift = (m: string, n: number) => { const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const STATUSES = [["active", "Active"], ["probation", "Probation"], ["notice", "Serving notice"]] as const;

// HR report (HR → Reports and Admin → Reports): headcount, joiners and leavers, attrition, payroll cost, hiring, exits and each
// person's performance for a month. The caller has checked the person is HR or an admin.
export default async function HrReport({ month, base, csv }: { month?: string; base: string; csv: string }) {
  const db = createAdminClient(), today = todayIST(), now = today.slice(0, 7), yearAgo = addDays(today, -365);
  const m = month && /^\d{4}-\d{2}$/.test(month) && month <= now ? month : now;
  const [people, { data: runs }, { data: slips }, { data: left }, { data: cands }] = await Promise.all([
    peopleReport(m),
    db.from("payroll_runs").select("id, month, status").order("month", { ascending: false }).limit(12),
    db.from("payslips").select("run_id, user_id, gross, net, employer_pf, employer_esi").gte("month", `${shift(now, -11)}-01`),
    db.from("resignations").select("user_id, reason, last_day, exit_rating, status").eq("status", "done").gte("last_day", yearAgo).order("last_day", { ascending: false }),
    db.from("candidates").select("stage, source, created_at, updated_at, joining_on"),
  ]);
  const depts = [...new Set(people.map((p) => p.dept))].sort((a, b) => (a || "~").localeCompare(b || "~"));
  const head = people.length, joined12 = people.filter((p) => p.joined && p.joined >= yearAgo).length, left12 = left?.length ?? 0;
  const months = Array.from({ length: 12 }, (_, i) => shift(now, i - 11));
  const lastRun = runs?.find((r) => r.status !== "draft"), cost = (runId: string) => (slips ?? []).filter((s) => s.run_id === runId);
  const sum = (xs: { gross: number; employer_pf: number; employer_esi: number }[]) => xs.reduce((a, s) => a + s.gross + s.employer_pf + s.employer_esi, 0);
  const C = cands ?? [], hired = C.filter((c) => c.stage === "joined" && c.updated_at >= yearAgo);
  const days = hired.map((c) => (Date.parse(c.joining_on ?? c.updated_at) - Date.parse(c.created_at)) / 864e5).filter((d) => d >= 0);
  const rated = (left ?? []).map((r) => r.exit_rating).filter((x): x is number => x != null);
  return (
    <>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Headcount" value={head} hint={STATUSES.map(([k, l]) => `${people.filter((p) => p.status === k).length} ${l.toLowerCase()}`).join(" · ")} />
        <Stat label="Joined · left (12 months)" value={`${joined12} · ${left12}`} hint="left = exits closed in HR → Exits" />
        <Stat label="Attrition (12 months)" value={pct(left12, head + left12)} hint="of everyone who worked here in the last 12 months" />
        <Stat label="Payroll cost" value={lastRun ? paise(sum(cost(lastRun.id))) : "-"} hint={lastRun ? `${monthLabel(lastRun.month.slice(0, 7))} · gross + employer PF and ESI` : "No payroll run yet"} />
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <section className="card overflow-x-auto"><h2 className="font-bold text-navy">Headcount by department</h2>
          <table className="table mt-2"><thead><tr><th>Department</th>{STATUSES.map(([k, l]) => <th key={k}>{l}</th>)}<th>Total</th></tr></thead>
            <tbody>{depts.map((d) => { const xs = people.filter((p) => p.dept === d); return (
              <tr key={d || "none"}><td className="font-semibold">{d || "No department"}</td>{STATUSES.map(([k]) => <td key={k}>{xs.filter((p) => p.status === k).length || ""}</td>)}<td className="font-semibold">{xs.length}</td></tr>); })}</tbody></table>
          <p className="muted mt-2 text-xs">{[...new Set(people.map((p) => p.type).filter(Boolean))].map((t) => `${people.filter((p) => p.type === t).length} ${t.replace("_", "-")}`).join(" · ")}</p></section>
        <section className="card overflow-x-auto"><h2 className="font-bold text-navy">Joiners and leavers</h2>
          <table className="table mt-2"><thead><tr><th>Month</th><th>Joined</th><th>Left</th></tr></thead>
            <tbody>{months.slice().reverse().map((x) => <tr key={x}><td>{monthLabel(x)}</td><td>{people.filter((p) => p.joined?.startsWith(x)).length || ""}</td><td>{(left ?? []).filter((r) => r.last_day?.startsWith(x)).length || ""}</td></tr>)}</tbody></table>
          <p className="muted mt-2 text-xs">Joined counts people still on the team.</p></section>
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <section className="card overflow-x-auto"><h2 className="font-bold text-navy">Payroll by month</h2>
          {runs?.length ? <table className="table mt-2"><thead><tr><th>Month</th><th>People</th><th>Gross</th><th>Cost to company</th><th>Take-home</th><th></th></tr></thead>
            <tbody>{runs.map((r) => { const xs = cost(r.id); return (
              <tr key={r.id}><td><a className="hover:underline" href={`/hr/payroll/${r.month.slice(0, 7)}`}>{monthLabel(r.month.slice(0, 7))}</a></td><td>{xs.length}</td><td>{paise(xs.reduce((a, s) => a + s.gross, 0))}</td><td className="font-semibold">{paise(sum(xs))}</td>
                <td>{paise(xs.reduce((a, s) => a + s.net, 0))}</td><td><Status s={RUN_STATUS[r.status as keyof typeof RUN_STATUS][1]} label={RUN_STATUS[r.status as keyof typeof RUN_STATUS][0]} /></td></tr>); })}</tbody></table>
            : <p className="muted mt-1 text-sm">No payroll yet (HR → Payroll).</p>}
          {lastRun ? <p className="muted mt-2 text-xs">{monthLabel(lastRun.month.slice(0, 7))} by department: {depts.map((d) => { const ids = people.filter((p) => p.dept === d).map((p) => p.id); return `${d || "No department"} ${paise(sum(cost(lastRun.id).filter((s) => ids.includes(s.user_id))))}`; }).join(" · ")}</p> : null}</section>
        <section className="card"><h2 className="font-bold text-navy">Hiring</h2>
          <ul className="mt-2 flex flex-wrap gap-2 text-sm">{(Object.keys(STAGES) as Stage[]).map((k) => <li key={k} className="rounded-lg bg-mist px-2 py-1">{STAGES[k]} <b>{C.filter((c) => c.stage === k).length}</b></li>)}</ul>
          <p className="mt-3 text-sm">{hired.length} joined in the last 12 months{days.length ? `, ${Math.round(days.reduce((a, x) => a + x, 0) / days.length)} days on average from applying to joining` : ""}.</p>
          {C.length ? <table className="table mt-2"><thead><tr><th>Source</th><th>Candidates</th><th>Joined</th></tr></thead>
            <tbody>{(Object.keys(SOURCES) as (keyof typeof SOURCES)[]).filter((k) => C.some((c) => c.source === k)).map((k) => <tr key={k}><td>{SOURCES[k]}</td><td>{C.filter((c) => c.source === k).length}</td><td>{C.filter((c) => c.source === k && c.stage === "joined").length}</td></tr>)}</tbody></table> : <p className="muted mt-1 text-sm">No candidates yet (HR → Hiring).</p>}</section>
      </div>

      <section className="card mb-6"><h2 className="font-bold text-navy">Exits (12 months)</h2>
        <p className="mt-1 text-sm">{left12} closed{rated.length ? ` · exit interview average ${(rated.reduce((a, x) => a + x, 0) / rated.length).toFixed(1)} / 5 (${EXIT_RATINGS[Math.round(rated.reduce((a, x) => a + x, 0) / rated.length)].slice(4)})` : ""}.</p>
        {left?.length ? <ul className="mt-2 space-y-1 text-sm text-slate-600">{left.slice(0, 6).map((r) => <li key={r.user_id + r.last_day}>“{r.reason.slice(0, 160)}”</li>)}</ul> : null}</section>

      <section id="performance" className="card mb-6 scroll-mt-6 overflow-x-auto p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
          <h2 className="font-bold text-navy">Employee performance · {monthLabel(m)}</h2>
          <nav className="flex gap-2 text-sm" aria-label="Month"><a className="btn-ghost px-3 py-1.5" href={`${base}m=${shift(m, -1)}#performance`}>← {monthLabel(shift(m, -1))}</a>
            {m < now ? <a className="btn-ghost px-3 py-1.5" href={`${base}m=${shift(m, 1)}#performance`}>{monthLabel(shift(m, 1))} →</a> : null}<Downloads className="btn-ghost px-3 py-1.5" href={`${csv}?m=${m}`} /></nav>
        </div>
        <table className="table mt-2"><thead><tr><th>Person</th><th>Days in · late · absent</th><th>Tasks done (90 days) · overdue</th><th>Last review</th><th>Average</th><th>Sales this month</th><th></th></tr></thead>
          <tbody>{people.map((p) => (
            <tr key={p.id} className="text-sm"><td><a className="font-semibold hover:underline" href={`/hr/employees/${p.id}`}>{p.name}</a><p className="muted text-xs">{[p.designation, p.dept].filter(Boolean).join(" · ")}</p></td>
              <td>{p.present} · {p.late} · <span className={p.absent ? "text-red-600" : ""}>{p.absent}</span></td>
              <td>{p.done90} · <span className={p.overdue ? "font-semibold text-red-600" : ""}>{p.overdue}</span></td>
              <td>{p.lastReview ? <>{p.lastReview.rating}/5 <span className="muted text-xs">{p.lastReview.period}</span></> : "-"}</td>
              <td>{p.avgRating != null ? <span title={RATINGS[Math.round(p.avgRating)]}>{p.avgRating.toFixed(1)} <span className="muted text-xs">({p.reviews})</span></span> : "-"}</td>
              <td>{p.sales ? <>{paise(p.sales.collected)}{p.sales.target ? <span className="muted text-xs"> · {pct(p.sales.collected, p.sales.target)} of target</span> : null}</> : ""}</td>
              <td className="text-xs">{p.plan ? <Status s="follow_up" label="On a plan" /> : null}{p.kudos ? <span title="Recognition in the last 12 months"> Recognised ×{p.kudos}</span> : null}</td></tr>))}</tbody></table>
        {!people.length ? <p className="muted p-5">No team members yet.</p> : null}
        <p className="muted px-5 pb-4 pt-2 text-xs">Attendance for {monthLabel(m)} as in HR; reviews are the manager&apos;s ratings (1 to 5); sales is collected against the month&apos;s target. Recognised = times recognised in the last 12 months.</p>
      </section>
    </>
  );
}
