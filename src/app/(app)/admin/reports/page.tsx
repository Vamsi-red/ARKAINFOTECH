import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageTitle, Stat, paise } from "@/components/app/ui";
import { scorecard } from "@/lib/scorecard";
import { LOST_REASONS, type LostReason } from "@/lib/lost";
import Bars from "./Bars";
import Revenue from "./Revenue";
import Academics from "./Academics";
import Builder from "./Builder";
import Departments from "./Departments";
import HrReport from "@/app/(app)/_content/hr/HrReport";
import PlacementReport from "@/app/(app)/_content/placements/Report";
import { reached } from "@/lib/stages";

export const metadata: Metadata = { title: "Reports" };
const RANGES = [["30", "30 days"], ["90", "90 days"], ["365", "12 months"], ["all", "All time"]] as const;
const daysBack = (n: number) => new Date(Date.now() - n * 864e5).toISOString();
const since = (d: string) => (d === "all" ? "2000-01-01" : daysBack(Number(d)));
const monthKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "-");
const TABS = [["sales", "Sales"], ["revenue", "Revenue"], ["academics", "Academics"], ["departments", "Departments"], ["people", "People"], ["placements", "Placements"], ["builder", "Builder"]] as const;
const NO_RANGE: string[] = ["departments", "people", "placements", "builder"];

export default async function Reports({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const raw = await searchParams, one = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : undefined);
  const sp = { d: one("d"), tab: one("tab"), m: one("m") }, q = sp.d ?? "";
  const d = RANGES.some(([k]) => k === q) ? q : "90";
  const tab = TABS.find(([k]) => k === sp.tab)?.[0] ?? "sales";
  const from = since(d), year = daysBack(365);
  const sb = await createClient();
  const head = (
    <>
      <PageTitle title="Reports" sub="Sales, revenue, learning, each department, people and placements.">
        {!NO_RANGE.includes(tab) ? <nav className="flex rounded-lg bg-white p-1 ring-1 ring-line" aria-label="Period">{RANGES.map(([k, t]) => (
          <a key={k} href={`/admin/reports?tab=${tab}&d=${k}`} className={`rounded-md px-3 py-1.5 text-sm font-semibold ${k === d ? "bg-brand text-white" : "text-slate-600"}`}>{t}</a>))}</nav> : null}
      </PageTitle>
      <nav className="mb-6 flex flex-wrap gap-1 border-b border-line" aria-label="Report">
        {TABS.map(([k, l]) => <a key={k} href={`/admin/reports?tab=${k}${!NO_RANGE.includes(k) ? `&d=${d}` : ""}`} aria-current={tab === k ? "page" : undefined}
          className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${tab === k ? "border-brand text-brand-600" : "border-transparent text-slate-500 hover:text-navy"}`}>{l}</a>)}
      </nav>
    </>
  );
  if (tab === "builder") return <>{head}<Builder sp={raw} /></>;
  if (tab === "revenue") return <>{head}<Revenue sb={sb} d={d} from={from} /></>;
  if (tab === "academics") return <>{head}<Academics sb={sb} from={from} /></>;
  if (tab === "departments") return <>{head}<Departments sb={sb} month={sp.m} /></>;
  if (tab === "people") return <>{head}<HrReport month={sp.m} base="/admin/reports?tab=people&" csv="/hr/reports/export" /></>;
  if (tab === "placements") return <>{head}<PlacementReport csv="/placement-cell/reports/export" /></>;
  const [{ data: pays }, { data: leads }, { data: courses }] = await Promise.all([
    sb.from("payments").select("amount, paid_at, provider, course_id, coupon_id, list_amount, profiles!payments_student_id_fkey(signup_channel)").eq("status", "paid").gte("paid_at", d === "365" || d === "all" ? from : year),
    sb.from("enquiries").select("status, channel, created_at, lost_reason").gte("created_at", from),
    sb.from("courses").select("id, title").order("sort_order"),
  ]);
  const all = pays ?? [], inRange = all.filter((p) => p.paid_at! >= from), L = leads ?? [];
  const sum = (xs: typeof all) => xs.reduce((a, p) => a + p.amount, 0);
  const revenue = sum(inRange), discounts = inRange.reduce((a, p) => a + Math.max(0, (p.list_amount ?? p.amount) - p.amount), 0);

  // last 12 months, oldest first
  const months = Array.from({ length: 12 }, (_, i) => { const t = new Date(); t.setDate(1); t.setMonth(t.getMonth() - 11 + i); return monthKey(t.toISOString()); });
  const byMonth = months.map((m) => { const xs = all.filter((p) => monthKey(p.paid_at!) === m); return { m, online: sum(xs.filter((p) => p.provider !== "manual")), manual: sum(xs.filter((p) => p.provider === "manual")) }; });
  const maxM = Math.max(1, ...byMonth.map((x) => x.online + x.manual));

  const byCourse = (courses ?? []).map((c) => { const xs = inRange.filter((p) => p.course_id === c.id); return { label: c.title, value: sum(xs), text: paise(sum(xs)), sub: `${xs.length} sale${xs.length === 1 ? "" : "s"}` }; })
    .filter((r) => r.value).sort((a, b) => b.value - a.value);

  // Funnel: a lead's stage is where it is now, so "reached contacted" = anything past new (lost counts as contacted).
  const n = L.length, contacted = L.filter((l) => l.status !== "new").length, interested = L.filter((l) => reached(l.status, "interested")).length, won = L.filter((l) => l.status === "enrolled").length;
  const channels = [...new Set(L.map((l) => l.channel ?? "unknown"))].map((ch) => {
    const xs = L.filter((l) => (l.channel ?? "unknown") === ch), money = sum(inRange.filter((p) => (p.profiles?.signup_channel ?? "unknown") === ch));
    return { ch, leads: xs.length, won: xs.filter((l) => l.status === "enrolled").length, money };
  }).sort((a, b) => b.leads - a.leads);

  const team = await scorecard(from);
  const closed = L.filter((l) => l.status === "closed");
  const lost = (Object.keys(LOST_REASONS) as LostReason[]).map((k) => ({ label: LOST_REASONS[k] as string, value: closed.filter((l) => l.lost_reason === k).length }))
    .concat([{ label: "No reason given", value: closed.filter((l) => !l.lost_reason).length }]).filter((r) => r.value).sort((a, b) => b.value - a.value)
    .map((r) => ({ ...r, text: String(r.value), sub: pct(r.value, closed.length) }));
  return (
    <>
      {head}
      <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Revenue" value={paise(revenue)} hint={`${inRange.length} payments · ${paise(sum(inRange.filter((p) => p.provider === "manual")))} manual`} />
        <Stat label="Average sale" value={inRange.length ? paise(Math.round(revenue / inRange.length)) : "-"} hint={discounts ? `${paise(discounts)} given in discounts` : "No discounts given"} />
        <Stat label="Leads" value={n} hint={`${won} became students`} />
        <Stat label="Lead → student" value={pct(won, n)} hint={`${pct(contacted, n)} of leads were contacted`} />
      </div>
      <section className="card mb-6"><h2 className="mb-4 font-bold text-navy">Revenue by month <span className="font-normal text-slate-500">(last 12 months)</span></h2>
        <div className="flex h-48 items-end gap-1.5 sm:gap-3">{byMonth.map((x) => (
          <div key={x.m} className="flex h-full flex-1 flex-col justify-end text-center" title={`${x.m}: ${paise(x.online + x.manual)} (online ${paise(x.online)}, manual ${paise(x.manual)})`}>
            <div className="rounded-t bg-brand/70" style={{ height: `${(x.manual / maxM) * 100}%` }} />
            <div className="bg-brand" style={{ height: `${(x.online / maxM) * 100}%` }} />
            <span className="mt-1 text-[10px] text-slate-500">{new Date(x.m + "-01").toLocaleDateString("en-IN", { month: "short" })}</span>
          </div>))}</div>
        <p className="mt-3 flex gap-4 text-xs text-slate-500"><span><span className="mr-1 inline-block h-2 w-3 bg-brand" />Online (Razorpay)</span><span><span className="mr-1 inline-block h-2 w-3 bg-brand/70" />Manual (UPI/cash/bank)</span></p>
      </section>
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card"><h2 className="mb-4 font-bold text-navy">Lead funnel</h2>
          <Bars rows={[
            { label: "Leads", value: n, text: String(n) },
            { label: "Contacted", value: contacted, text: String(contacted), sub: pct(contacted, n) },
            { label: "Interested", value: interested, text: String(interested), sub: pct(interested, n) },
            { label: "Enrolled", value: won, text: String(won), sub: pct(won, n) },
          ]} />
          <p className="muted mt-4 text-xs">Counts leads received in this period by the stage they have reached.</p>
        </section>
        <section className="card"><h2 className="mb-4 font-bold text-navy">Revenue by course</h2>
          {byCourse.length ? <Bars rows={byCourse} /> : <p className="muted">No sales in this period.</p>}</section>
      </div>
      <section id="sources" className="card mt-6 scroll-mt-6 overflow-x-auto"><h2 className="mb-3 font-bold text-navy">Sources</h2>
        {channels.length ? <table className="table"><thead><tr><th>Source</th><th>Leads</th><th>Became students</th><th>Conversion</th><th>Revenue from sign-ups</th></tr></thead>
          <tbody>{channels.map((c) => <tr key={c.ch}><td><a className="hover:underline" href={`/admin/enquiries?view=list&channel=${encodeURIComponent(c.ch)}`}>{c.ch}</a></td><td>{c.leads}</td><td>{c.won}</td><td>{pct(c.won, c.leads)}</td><td>{paise(c.money)}</td></tr>)}</tbody></table>
          : <p className="muted">No leads in this period.</p>}
        <p className="muted mt-3 text-xs">Sources are tracked from 12 Dec 2026; older leads show as “unknown”.</p>
      </section>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <section className="card overflow-x-auto"><h2 className="mb-3 font-bold text-navy">Counsellor scorecard</h2>
          {team.some((t) => t.leads) ? <table className="table"><thead><tr><th>Person</th><th>Leads</th><th>Contacted</th><th>Students</th><th>Conversion</th><th>Lost</th><th>Revenue</th></tr></thead>
            <tbody>{team.filter((t) => t.leads || t.role === "counsellor").map((t) => <tr key={t.id}><td>{t.name}<p className="muted text-xs">{t.role}</p></td><td>{t.leads}</td><td>{pct(t.contacted, t.leads)}</td><td>{t.enrolled}</td><td>{pct(t.enrolled, t.leads)}</td><td>{t.lost}</td><td>{paise(t.revenue)}</td></tr>)}</tbody></table>
            : <p className="muted">Assign leads to people (or turn on auto-assign in Team) to see results per counsellor.</p>}
          <p className="muted mt-3 text-xs">Leads received in this period, by owner. Revenue is what students from leads they won paid for that course in the period.</p>
        </section>
        <section className="card"><h2 className="mb-4 font-bold text-navy">Why leads were lost</h2>
          {lost.length ? <Bars rows={lost} /> : <p className="muted">No lost leads in this period.</p>}</section>
      </div>
    </>
  );
}
