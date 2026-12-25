import { peopleReport } from "@/lib/hr-report";
import { hours, trainerReport } from "@/lib/trainer-report";
import { monthLabel, nextMonthStart } from "@/lib/accounts";
import { meFor } from "@/lib/auth";
import { ActivityTable } from "../Activity";
import { Stat, paise } from "@/components/app/ui";
import type { Ctx } from "./Ops";
import { has } from "@/lib/roles";

const prev = (m: string) => { const [y, mo] = m.split("-").map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`; };

// My performance (team members, not admins): a month's attendance, tasks, reviews, recognition, and sales or classes for those roles.
export async function Performance({ c, month: m }: { c: Ctx; month?: string }) {
  const cur = c.today.slice(0, 7), month = /^\d{4}-(0[1-9]|1[0-2])$/.test(m ?? "") && m! <= cur ? m! : cur;
  const [people, trainer] = await Promise.all([
    peopleReport(month),
    has(c.profile, "trainer") ? trainerReport(`${month}-01T00:00:00+05:30`, `${nextMonthStart(month)}T00:00:00+05:30`, c.me) : Promise.resolve([]),
  ]);
  const me = people.find((p) => p.id === c.me), t = trainer[0];
  const link = (x: string) => `${c.here}?tab=performance&m=${x}`;
  if (!me) return <p className="muted card">Your numbers show here once you&apos;re on the team.</p>;
  return (
    <>
      <nav className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <a className="btn-ghost !py-1.5" href={link(prev(month))}>← {monthLabel(prev(month))}</a><b className="px-2 text-navy">{monthLabel(month)}{month === cur ? " (so far)" : ""}</b>
        {month < cur ? <a className="btn-ghost !py-1.5" href={link(nextMonthStart(month).slice(0, 7))}>{monthLabel(nextMonthStart(month).slice(0, 7))} →</a> : null}
      </nav>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Days present" value={me.present} hint={`${me.late} late · ${me.absent} absent · ${me.leave} on leave`} />
        <Stat label="Tasks done" value={me.done90} hint={`last 90 days · ${me.overdue} overdue now`} />
        <Stat label="Last review" value={me.lastReview?.rating ? `${me.lastReview.rating} / 5` : "-"} hint={me.lastReview ? `${me.lastReview.period}${me.avgRating ? ` · average ${me.avgRating.toFixed(1)} over ${me.reviews}` : ""}` : "no review yet"} />
        <Stat label="Recognition" value={me.kudos} hint={`last 12 months${me.plan ? " · on an improvement plan" : ""}`} />
        {me.sales ? <Stat label="Collected" value={paise(me.sales.collected)} hint={`${me.sales.target ? `${Math.round((me.sales.collected / me.sales.target) * 100)}% of ${paise(me.sales.target)}` : "no target"} · ${me.sales.enrols} enrolment${me.sales.enrols === 1 ? "" : "s"}`} /> : null}
        {t ? <>
          <Stat label="Classes held" value={t.held} hint={`${hours(t.minutes)} taught · ${t.cancelled} cancelled`} />
          <Stat label="Started late" value={t.late} hint={`${t.missed} not started`} />
          {t.pay ? <Stat label="Class pay" value={paise(t.pay)} hint="at your batches' hourly rates" /> : null}
        </> : null}
      </div>
      <p className="muted mt-4 text-sm">Attendance is from your check-ins and leave; reviews and recognition from <a className="underline" href={meFor(c.role)}>My HR</a>.
        {me.sales && c.role === "counsellor" ? <> Sales in detail: <a className="underline" href="/sales/incentives">My performance</a>.</> : null}</p>
    </>
  );
}

// Activity: what you added, changed or deleted, and changes to your account. Managers can look at each person who reports to them.
export async function MyActivity({ c, who, before }: { c: Ctx; who?: string; before?: string }) {
  const person = who && c.reports.includes(who) ? who : c.me, PAGE = 50;
  let q = c.db.from("change_log").select("*").or(`actor_id.eq.${person},and(table_name.eq.profiles,row_id.eq.${person})`).order("id", { ascending: false }).limit(PAGE);
  if (before && /^\d+$/.test(before)) q = q.lt("id", Number(before));
  const { data: rows } = await q;
  const base = `${c.here}?tab=activity${person !== c.me ? `&who=${person}` : ""}`;
  return (
    <>
      {c.reports.length ? <form className="mb-4 flex flex-wrap items-end gap-3" method="get"><input type="hidden" name="tab" value="activity" />
        <label className="block"><span className="label">Whose</span><select className="input" name="who" defaultValue={person}><option value={c.me}>Mine</option>
          {c.reports.map((id) => <option key={id} value={id}>{c.name(id)}</option>)}</select></label><button className="btn-ghost">Show</button></form> : null}
      <p className="muted mb-3 text-sm">{person === c.me ? "Everything you added, changed or deleted, and changes to your account." : `What ${c.name(person)} added, changed or deleted.`}{c.isAdmin ? <> Everyone&apos;s: <a className="underline" href="/admin/history">History</a>.</> : null}</p>
      <section className="card overflow-x-auto p-0"><ActivityTable rows={rows ?? []} links={c.isAdmin} empty="Nothing recorded yet." /></section>
      {rows?.length === PAGE ? <p className="mt-4 text-center"><a className="btn-ghost" href={`${base}&before=${rows[rows.length - 1].id}`}>Older →</a></p> : null}
    </>
  );
}
