import type { Metadata } from "next";
import { requireLeads } from "@/lib/auth";
import { findEnquiries, todayIST } from "@/lib/enquiry-query";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { after } from "next/server";
import { sweepStaleLeads, daysLeft, leadScore, monthOf, monthRange, monthStats, pipelineValue, SCORE_TONE } from "@/lib/sales-team";
import { toggleLeave } from "@/app/actions/sales";
import { Flash, PageTitle, Stat, paise } from "@/components/app/ui";
import { OPEN_STAGES, STAGES, STAGE_LABEL, stageLabel } from "@/lib/stages";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Sales dashboard" };

const Bar = ({ value, of, label }: { value: number; of: number; label: string }) => {
  const pct = of ? Math.min(100, Math.round((value / of) * 100)) : 0;
  return (
    <div><div className="flex justify-between text-sm"><span className="font-semibold text-navy">{label}</span><span className="text-slate-500">{of ? `${pct}%` : "no target set"}</span></div>
      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-mist"><div className={`h-full rounded-full ${pct >= 100 ? "bg-emerald-500" : "bg-brand-600"}`} style={{ width: `${pct}%` }} /></div></div>
  );
};

export default async function SalesHome({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { profile } = await requireLeads("/sales");
  const sp = await searchParams;
  after(() => sweepStaleLeads());
  const month = monthOf(), { label } = monthRange(month), left = daysLeft(month);
  const sb = await createClient();
  const [board, due, unassigned, { data: open }, { count: callsToday }, { data: mine }] = await Promise.all([
    monthStats(month),
    findEnquiries({ due: "1", owner: "me" }, 20, profile.id),
    findEnquiries({ owner: "none", status: "new" }, 10, profile.id),
    sb.from("enquiries").select("id, name, phone, status, hot, source, created_at, college, email, course_label, expected_amount, courses(title, fee)").eq("owner_id", profile.id).in("status", OPEN_STAGES).limit(1000),
    createAdminClient().from("call_logs").select("id", { count: "exact", head: true }).eq("user_id", profile.id).gte("created_at", `${todayIST()}T00:00:00+05:30`),
    sb.from("enquiries").select("status").eq("owner_id", profile.id).limit(20000),
  ]);
  const byStage = STAGES.map((s) => [s, (mine ?? []).filter((l) => l.status === s).length] as const);
  const me = board.find((r) => r.id === profile.id);
  const rank = board.findIndex((r) => r.id === profile.id) + 1;
  const pipeline = pipelineValue((open ?? []).map((l) => ({ status: l.status, hot: l.hot, fee: l.expected_amount !== null ? l.expected_amount / 100 : l.courses?.fee ?? 0 })));
  const hot = (open ?? []).map((l) => ({ ...l, score: leadScore(l) })).filter((l) => l.score.label === "Hot").sort((a, b) => b.score.points - a.score.points).slice(0, 8);
  const gap = me && me.targetRevenue > me.collected ? me.targetRevenue - me.collected : 0;
  return (
    <>
      <PageTitle title={`Hi ${(profile.full_name || "there").split(" ")[0]}`} sub={`${label} · ${left} day${left === 1 ? "" : "s"} left${rank ? ` · you're #${rank} of ${board.length}` : ""}`}>
        <a className="btn" href="/sales/next">Start calling →</a>
        <form action={toggleLeave}><button className="btn-ghost">{profile.on_leave ? "I'm back from leave" : "I'm on leave"}</button></form>
      </PageTitle>
      <Flash ok={sp.ok} error={sp.error} />
      {profile.on_leave ? <p className="mb-6 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">You&apos;re on leave: new leads aren&apos;t being assigned to you.</p> : null}

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card p-0"><div className="flex items-center justify-between px-5 pt-5"><h2 className="font-bold text-navy">Follow up today</h2><a className="text-sm text-brand-600 underline" href="/sales/enquiries?due=1&owner=me">All</a></div>
          {due.length ? <ul className="mt-2 divide-y divide-line">{due.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm"><div><a className="font-semibold text-navy hover:underline" href={`/sales/enquiries/${e.id}`}>{e.name}</a><p className="text-slate-500">{e.courses?.title ?? e.course_label ?? "General"} · {e.phone}</p></div>
              <span className="pill shrink-0 bg-red-50 text-red-700">{e.next_follow_up ? dayLabel(e.next_follow_up) : "waiting 24h+"}</span></li>))}</ul>
            : <p className="muted px-5 pb-5 pt-2">Nothing due. Nice work.</p>}</section>

        <section className="card p-0"><div className="px-5 pt-5"><h2 className="font-bold text-navy">Hottest leads</h2></div>
          {hot.length ? <ul className="mt-2 divide-y divide-line">{hot.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm"><div><a className="font-semibold text-navy hover:underline" href={`/sales/enquiries/${e.id}`}>{e.name}</a><p className="text-slate-500">{e.courses?.title ?? e.course_label ?? "General"} · {stageLabel(e.status)}</p></div>
              <span className={`pill shrink-0 ${SCORE_TONE.Hot}`}>{e.hot ? "Hot: checkout" : "Hot"}</span></li>))}</ul>
            : <p className="muted px-5 pb-5 pt-2">No hot leads right now.</p>}</section>
      </div>

      <section className="card my-6 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">
          <h2 className="font-bold text-navy">This month&apos;s target</h2>
          <Bar label={`Collected ${paise(me?.collected ?? 0)}${me?.targetRevenue ? ` of ${paise(me.targetRevenue)}` : ""}`} value={me?.collected ?? 0} of={me?.targetRevenue ?? 0} />
          <Bar label={`Enrolments ${me?.enrols ?? 0}${me?.targetEnrols ? ` of ${me.targetEnrols}` : ""}`} value={me?.enrols ?? 0} of={me?.targetEnrols ?? 0} />
          {gap ? <p className="text-sm text-slate-600">Need <b>{paise(gap)}</b> more: about <b>{paise(Math.ceil(gap / Math.max(1, left)))}</b> a day.</p>
            : me?.targetRevenue ? <p className="text-sm font-semibold text-emerald-700">Target reached. Everything more earns the higher incentive rate.</p> : null}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Incentive so far" value={paise(me?.incentive ?? 0)} hint={<a className="underline" href="/sales/incentives">How it&apos;s worked out</a>} />
          <Stat label="Calls today" value={callsToday ?? 0} hint={`${me?.calls ?? 0} this month`} />
          <Stat label="Pipeline value" value={paise(pipeline)} hint={`${open?.length ?? 0} open leads, weighted by stage`} />
          <Stat label="Follow-ups due" value={due.length} hint={due.length ? "today or overdue" : "all clear"} />
        </div>
      </section>

      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <section className="card p-0"><div className="flex items-center justify-between px-5 pt-5"><h2 className="font-bold text-navy">Unassigned new leads</h2><a className="text-sm text-brand-600 underline" href="/sales/enquiries?owner=none&view=list">All</a></div>
          {unassigned.length ? <ul className="mt-2 divide-y divide-line">{unassigned.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm"><div><a className="font-semibold text-navy hover:underline" href={`/sales/enquiries/${e.id}`}>{e.name}</a><p className="text-slate-500">{e.courses?.title ?? e.course_label ?? "General"}</p></div>
              <a className="text-sm font-semibold text-brand-600 underline" href={`/sales/enquiries/${e.id}`}>Pick up</a></li>))}</ul>
            : <p className="muted px-5 pb-5 pt-2">No unassigned leads waiting.</p>}</section>

        <section className="card p-0"><div className="px-5 pt-5"><h2 className="font-bold text-navy">Team leaderboard · {label}</h2></div>
          {board.length ? <ol className="mt-2 divide-y divide-line">{board.map((r, i) => (
            <li key={r.id} className={`flex items-center justify-between gap-3 px-5 py-2.5 text-sm ${r.id === profile.id ? "bg-mist font-semibold" : ""}`}>
              <span><span className="mr-2 inline-block w-6 text-slate-400">{i < 3 ? <b className="text-amber-600">#{i + 1}</b> : `#${i + 1}`}</span>{r.name}{r.id === profile.id ? " (you)" : ""}</span>
              <span className="text-slate-600">{paise(r.collected)} · {r.enrols} enrolled</span></li>))}</ol>
            : <p className="muted px-5 pb-5 pt-2">No one on the sales team yet.</p>}</section>
      </div>

      <section className="card mb-6"><div className="mb-3 flex items-baseline justify-between gap-3"><h2 className="font-bold text-navy">My leads by stage</h2><a className="text-sm text-brand-600 underline" href="/sales/enquiries?owner=me">Board</a></div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">{byStage.map(([s, n]) => (
          <a key={s} href={`/sales/enquiries?view=list&owner=me&status=${s}`} className="rounded-xl bg-mist p-3 text-center hover:ring-1 hover:ring-brand"><p className="text-2xl font-bold text-navy">{n}</p><p className="text-xs text-slate-500">{STAGE_LABEL[s]}</p></a>))}</div>
      </section>
    </>
  );
}
