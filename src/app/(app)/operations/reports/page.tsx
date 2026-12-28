import type { Metadata } from "next";
import { requireOps } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { allRows, monthLabel } from "@/lib/accounts";
import { ISSUE_AREA } from "@/lib/ops";
import { PageTitle, Stat, paise } from "@/components/app/ui";

export const metadata: Metadata = { title: "Reports" };
const RANGES = [["3", "3 months"], ["6", "6 months"], ["12", "12 months"]] as const;
const ym = (ts: string) => new Date(Date.parse(ts) + 330 * 60_000).toISOString().slice(0, 7);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : null);
const span = (h: number | null) => (h === null ? "-" : h < 1 ? "under 1 h" : h < 24 ? `${Math.round(h)} h` : `${(h / 24).toFixed(1)} days`);
const hoursBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 3600e3;

// Purchases and the issue desk over a few months: by month, by department and by area, and how long things take.
export default async function OpsReports({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  await requireOps();
  const q = (await searchParams).m ?? "", m = RANGES.some(([k]) => k === q) ? Number(q) : 6;
  const [y, mo] = todayIST().slice(0, 7).split("-").map(Number);
  const months = Array.from({ length: m }, (_, i) => new Date(Date.UTC(y, mo - 1 - i, 1)).toISOString().slice(0, 7)).reverse();
  const from = `${months[0]}-01T00:00:00+05:30`, db = createAdminClient(); // role checked above
  const [buys, issues, { data: depts }] = await Promise.all([
    allRows((a, b) => db.from("purchase_requests").select("department_id, estimate, status, created_at, decided_at, expense_id, expenses(amount)").gte("created_at", from).order("id").range(a, b)),
    allRows((a, b) => db.from("issues").select("area, status, priority, created_at, resolved_at").gte("created_at", from).order("id").range(a, b)),
    db.from("departments").select("id, name").order("sort_order"),
  ]);
  const spent = (p: (typeof buys)[number]) => p.expenses?.amount ?? 0;
  const decided = buys.filter((p) => p.decided_at && (p.status === "approved" || p.status === "rejected"));
  const resolved = issues.filter((i) => i.status === "resolved" && i.resolved_at);
  const byMonth = months.map((k) => {
    const b = buys.filter((p) => ym(p.created_at) === k), i = issues.filter((x) => ym(x.created_at) === k);
    return { k, asked: b.length, approved: b.filter((p) => p.status === "approved").length, rejected: b.filter((p) => p.status === "rejected").length, spent: b.reduce((a, p) => a + spent(p), 0),
      issues: i.length, fixed: i.filter((x) => x.status === "resolved").length };
  });
  const byDept = [...(depts ?? []), { id: null, name: "No department" }].map((d) => {
    const b = buys.filter((p) => p.department_id === d.id);
    return { name: d.name, asked: b.length, bought: b.filter((p) => p.expense_id).length, spent: b.reduce((a, p) => a + spent(p), 0) };
  }).filter((d) => d.asked);
  const byArea = Object.entries(ISSUE_AREA).map(([k, l]) => {
    const i = issues.filter((x) => x.area === k), done = i.filter((x) => x.status === "resolved" && x.resolved_at);
    return { l, opened: i.length, open: i.filter((x) => x.status !== "resolved").length, urgent: i.filter((x) => x.priority === "high").length, fix: avg(done.map((x) => hoursBetween(x.created_at, x.resolved_at!))) };
  }).filter((a) => a.opened);
  return (
    <>
      <PageTitle title="Reports" sub="Purchases and the issue desk, month by month.">
        <nav className="flex rounded-lg bg-white p-1 ring-1 ring-line" aria-label="Period">{RANGES.map(([k, t]) => (
          <a key={k} href={`?m=${k}`} className={`rounded-md px-3 py-1.5 text-sm font-semibold ${Number(k) === m ? "bg-brand text-white" : "text-slate-600"}`}>{t}</a>))}</nav>
      </PageTitle>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Purchase requests" value={buys.length} hint={`${buys.filter((p) => p.status === "approved").length} approved · ${buys.filter((p) => p.status === "rejected").length} turned down`} />
        <Stat label="Spent on purchases" value={paise(buys.reduce((a, p) => a + spent(p), 0))} hint={`time to decide: ${span(avg(decided.map((p) => hoursBetween(p.created_at, p.decided_at!))))} on average`} />
        <Stat label="Issues reported" value={issues.length} hint={`${issues.filter((i) => i.status !== "resolved").length} still open`} />
        <Stat label="Time to fix" value={span(avg(resolved.map((i) => hoursBetween(i.created_at, i.resolved_at!))))} hint={`average over ${resolved.length} resolved`} />
      </div>
      <section className="card mb-6 overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">By month</h2>
        <table className="table mt-2 min-w-[640px]"><thead><tr><th>Month</th><th className="text-right">Purchases asked</th><th className="text-right">Approved</th><th className="text-right">Turned down</th><th className="text-right">Spent</th><th className="text-right">Issues</th><th className="text-right">Resolved</th></tr></thead>
          <tbody>{byMonth.map((r) => <tr key={r.k}><td>{monthLabel(r.k)}</td><td className="text-right">{r.asked}</td><td className="text-right">{r.approved}</td><td className="text-right">{r.rejected}</td>
            <td className="text-right">{r.spent ? paise(r.spent) : "-"}</td><td className="text-right">{r.issues}</td><td className="text-right">{r.fixed}</td></tr>)}</tbody></table>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">Purchases by department</h2>
          {byDept.length ? <table className="table mt-2"><thead><tr><th>Department</th><th className="text-right">Asked</th><th className="text-right">Bought</th><th className="text-right">Spent</th></tr></thead>
            <tbody>{byDept.map((d) => <tr key={d.name}><td>{d.name}</td><td className="text-right">{d.asked}</td><td className="text-right">{d.bought}</td><td className="text-right">{d.spent ? paise(d.spent) : "-"}</td></tr>)}</tbody></table>
            : <p className="muted p-5 text-sm">No purchase requests in this period.</p>}
        </section>
        <section className="card overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">Issues by area</h2>
          {byArea.length ? <table className="table mt-2"><thead><tr><th>Area</th><th className="text-right">Reported</th><th className="text-right">Still open</th><th className="text-right">Urgent</th><th className="text-right">Time to fix</th></tr></thead>
            <tbody>{byArea.map((a) => <tr key={a.l}><td>{a.l}</td><td className="text-right">{a.opened}</td><td className="text-right">{a.open}</td><td className="text-right">{a.urgent}</td><td className="text-right">{span(a.fix)}</td></tr>)}</tbody></table>
            : <p className="muted p-5 text-sm">No issues reported in this period.</p>}
        </section>
      </div>
      <p className="muted mt-3 text-xs">Spent is what Accounts recorded for each bought request. Time to decide runs from the request to the approval or turn-down; time to fix from the report to resolved.</p>
    </>
  );
}
