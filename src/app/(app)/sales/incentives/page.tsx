import type { Metadata } from "next";
import { requireLeads } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRules, isMonth, monthOf, monthRange, monthStats, periodOf, periodStats, quarterOf, type MonthRow } from "@/lib/sales-team";
import { fyOf } from "@/lib/accounts";
import { PageTitle, Stat, paise, day } from "@/components/app/ui";

export const metadata: Metadata = { title: "My performance" };

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "-");
const mins = (m: number | null) => (m == null ? "-" : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`);
const LINES: [string, (r: MonthRow) => React.ReactNode][] = [
  ["Collected", (r) => <>{paise(r.collected)}{r.targetRevenue ? <p className="text-xs text-slate-500">{pct(r.collected, r.targetRevenue)} of {paise(r.targetRevenue)}</p> : null}</>],
  ["Enrolments", (r) => `${r.enrols}${r.targetEnrols ? ` of ${r.targetEnrols}` : ""}`],
  ["New leads", (r) => String(r.leads)],
  ["Contacted", (r) => pct(r.contacted, r.leads)],
  ["First contact (average)", (r) => mins(r.firstContactMins)],
  ["Calls", (r) => String(r.calls)],
  ["Conversion", (r) => `${pct(r.won, r.leads)} (${r.won} won)`],
  ["Incentive", (r) => paise(r.incentive)],
];

export default async function Incentives({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { profile } = await requireLeads("/sales");
  const sp = await searchParams;
  const month = isMonth(sp.month) ? sp.month : monthOf();
  const { from, to, label } = monthRange(month);
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); return monthOf(d); });
  const db = createAdminClient();
  const now = monthOf(), periods = [periodOf(now), periodOf(quarterOf(now)), periodOf(`FY${fyOf(now)}`)];
  const [[me], r, { data: pays }, perf] = await Promise.all([
    monthStats(month, profile.id), getRules(),
    db.from("payments").select("id, amount, gst_amount, paid_at, provider, profiles!payments_student_id_fkey(full_name), courses(title)").eq("credited_to", profile.id).eq("status", "paid").gte("paid_at", from).lt("paid_at", to).order("paid_at", { ascending: false }),
    Promise.all(periods.map((p) => periodStats(p.months, profile.id).then((x) => x[0]))),
  ]);
  const c = me?.collected ?? 0, t = me?.targetRevenue ?? 0;
  const upTo = t ? Math.min(c, t) : c, above = t ? Math.max(0, c - t) : 0, extraEnrols = Math.max(0, (me?.enrols ?? 0) - r.per_enrol_after);
  return (
    <>
      <PageTitle title="My performance" sub="This month, quarter and financial year so far." />
      <section className="card mb-6 overflow-x-auto p-0"><h2 className="sr-only">My performance</h2>
        <table className="table"><thead><tr><th><span className="sr-only">Measure</span></th>{periods.map((p, i) => <th key={p.key}>{["This month", "This quarter", "This year"][i]}<p className="text-xs font-normal normal-case text-slate-500">{p.label}</p></th>)}</tr></thead>
          <tbody>{LINES.map(([h, f]) => <tr key={h}><td className="font-semibold">{h}</td>{perf.map((x, i) => <td key={i}>{x ? f(x) : "-"}</td>)}</tr>)}</tbody></table>
        <p className="muted px-5 pb-5 text-xs">Quarter and year targets are your monthly targets added up. Leads and conversion count leads that came to you in the period.</p></section>

      <div id="incentives" className="mb-4 flex flex-wrap items-end justify-between gap-3 scroll-mt-6">
        <div><h2 className="text-xl font-bold text-navy">My incentives</h2><p className="muted text-sm">{label}. Collections count before GST, for payments from leads you own.</p></div>
        <form method="get" action="#incentives" className="flex gap-2"><select className="input" name="month" defaultValue={month} aria-label="Month">{months.map((m) => <option key={m} value={m}>{monthRange(m).label}</option>)}</select><button className="btn-ghost">Show</button></form>
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Collected" value={paise(c)} hint={t ? `target ${paise(t)}` : "no target set"} />
        <Stat label="Enrolments" value={me?.enrols ?? 0} hint={me?.targetEnrols ? `target ${me.targetEnrols}` : undefined} />
        <Stat label="Incentive earned" value={paise(me?.incentive ?? 0)} />
        <Stat label="Paid out" value={me?.paidOut != null ? paise(me.paidOut) : "Not yet"} />
      </div>
      <section className="card mb-6 space-y-1.5 text-sm">
        <h2 className="mb-2 font-bold text-navy">How it&apos;s worked out</h2>
        <p className="flex justify-between"><span>{r.base_pct}% of {t ? "collections up to your target" : "collections"} ({paise(upTo)})</span><b>{paise(Math.round((upTo * r.base_pct) / 100))}</b></p>
        {t ? <p className="flex justify-between"><span>{r.bonus_pct}% of collections above your target ({paise(above)})</span><b>{paise(Math.round((above * r.bonus_pct) / 100))}</b></p> : null}
        {r.per_enrol ? <p className="flex justify-between"><span>₹{r.per_enrol.toLocaleString("en-IN")} per enrolment{r.per_enrol_after ? ` after the first ${r.per_enrol_after}` : ""} ({extraEnrols})</span><b>{paise(extraEnrols * r.per_enrol * 100)}</b></p> : null}
        <p className="flex justify-between border-t border-line pt-2 text-base"><span className="font-semibold">Total</span><b className="text-navy">{paise(me?.incentive ?? 0)}</b></p>
      </section>
      <div className="card overflow-x-auto p-0"><table className="table">
        <thead><tr><th>Paid on</th><th>Student</th><th>Course</th><th>How</th><th className="text-right">Counts (before GST)</th></tr></thead>
        <tbody>{(pays ?? []).map((p) => <tr key={p.id}><td>{day(p.paid_at)}</td><td>{p.profiles?.full_name}</td><td>{p.courses?.title}</td><td>{p.provider === "manual" ? "Cash / UPI" : "Online"}</td><td className="text-right">{paise(p.amount - p.gst_amount)}</td></tr>)}</tbody>
      </table>{!pays?.length ? <p className="muted p-6 text-center">No payments credited to you in {label} yet.</p> : null}</div>
    </>
  );
}
