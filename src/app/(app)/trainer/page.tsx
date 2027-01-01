import type { Metadata } from "next";
import { requireBatchArea } from "@/lib/auth";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageTitle, Stat, paise } from "@/components/app/ui";
import { allRows, monthLabel, nextMonthStart } from "@/lib/accounts";
import { START_EARLY_MIN } from "@/lib/classes";
import { startClass } from "@/app/actions/teaching";
import { todayIST } from "@/lib/enquiry-query";
import { hours, trainerReport } from "@/lib/trainer-report";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "My batches" };
const when = (d: string) => new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const time = (d: string) => new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
const istDay = (d: string) => new Date(Date.parse(d) + 330 * 60000).toISOString().slice(0, 10);
const ago = (days: number) => new Date(Date.now() - days * 864e5).toISOString(), inMin = (m: number) => new Date(Date.now() + m * 60000).toISOString();

// Today's classes and what's waiting for the trainer first, then their batches, then the month's numbers.
export default async function TrainerHome() {
  const { profile } = await requireBatchArea("/trainer");
  const sb = await createClient();
  const { data: batches } = await sb.from("batches").select("id, name, starts_on, ends_on, schedule, courses(title)").eq("trainer_id", profile.id).order("starts_on", { ascending: false });
  const ids = (batches ?? []).map((b) => b.id), now = inMin(0), today = todayIST();
  const month = today.slice(0, 7);
  const [{ data: sessions }, { data: tasks }, { data: enrol }, { data: qs }] = ids.length ? await Promise.all([
    sb.from("class_sessions").select("id, batch_id, starts_at, minutes, meet_url, title, started_at, cancelled_at, recording_url").in("batch_id", ids).gte("starts_at", ago(30)).order("starts_at"),
    sb.from("assignments").select("id, batch_id, submissions(status)").in("batch_id", ids),
    sb.from("enrolments").select("batch_id").in("batch_id", ids).eq("status", "active"),
    sb.from("tickets").select("batch_id").in("batch_id", ids).eq("status", "open"),
  ]) : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];
  const ends = (s: { starts_at: string; minutes: number }) => new Date(Date.parse(s.starts_at) + s.minutes * 60000).toISOString();
  const classes = (sessions ?? []).filter((s) => !s.cancelled_at), over = classes.filter((s) => ends(s) <= now).map((s) => s.id);
  const taken = new Set((over.length ? await allRows((a, b) => sb.from("attendance").select("session_id").in("session_id", over).order("session_id").range(a, b)) : []).map((t) => t.session_id));
  const next = classes.filter((s) => s.starts_at >= now), todays = (sessions ?? []).filter((s) => istDay(s.starts_at) === today);
  const later = next.find((s) => istDay(s.starts_at) > today), soon = inMin(START_EARLY_MIN), week = inMin(7 * 1440);
  const name = (bid: string) => (batches ?? []).find((b) => b.id === bid)?.name ?? "";
  // per batch, most urgent first; only what's waiting shows
  const todo = ids.flatMap((bid) => {
    const mine = classes.filter((s) => s.batch_id === bid), go = (tab: string) => `/trainer/batches/${bid}?tab=${tab}`;
    const rows: [number, string, string, string, string][] = [
      [(qs ?? []).filter((q) => q.batch_id === bid).length, "student question waiting", "student questions waiting", go("messages"), name(bid)],
      [mine.filter((s) => ends(s) <= now && !taken.has(s.id)).length, "class without attendance", "classes without attendance", go("classes"), name(bid)],
      [(tasks ?? []).filter((t) => t.batch_id === bid).flatMap((t) => t.submissions).filter((x) => x.status === "submitted" || x.status === "reviewing").length, "submission to review", "submissions to review", go("assignments"), name(bid)],
      [mine.filter((s) => s.starts_at >= ago(14) && ends(s) <= now && (s.started_at || taken.has(s.id)) && !s.recording_url).length, "class recording to add (last 14 days)", "class recordings to add (last 14 days)", go("classes"), name(bid)],
      [mine.filter((s) => s.starts_at >= now && s.starts_at <= week && !s.meet_url).length, "class this week without a link", "classes this week without a link", go("classes"), name(bid)],
    ];
    return rows.filter(([n]) => n > 0);
  }).sort((a, b) => ["question", "attendance", "review", "recording", "link"].findIndex((k) => a[1].includes(k)) - ["question", "attendance", "review", "recording", "link"].findIndex((k) => b[1].includes(k)));
  const [[me], { data: paid }] = await Promise.all([
    trainerReport(`${month}-01T00:00:00+05:30`, `${nextMonthStart(month)}T00:00:00+05:30`, profile.id),
    sb.from("trainer_payouts").select("month, amount, paid_on").eq("trainer_id", profile.id).order("month", { ascending: false }).limit(3),
  ]);
  const count = (bid: string) => (enrol ?? []).filter((e) => e.batch_id === bid).length;
  const toReview = (bid: string) => (tasks ?? []).filter((t) => t.batch_id === bid).flatMap((t) => t.submissions).filter((s) => s.status === "submitted" || s.status === "reviewing").length;
  return (
    <>
      <PageTitle title={`Hi ${(profile.full_name || "there").split(" ")[0]}`} sub={`${dayLabel(today)} · your classes, attendance, recordings and students' work`} />
      {ids.length ? <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-bold text-navy">Today</h2>
          {todays.length ? <ul className="mt-2 divide-y divide-line">{todays.map((s) => {
            const done = ends(s) <= now, live = !s.cancelled_at && !s.started_at && !done && s.starts_at <= soon, open = `/trainer/batches/${s.batch_id}?tab=classes`;
            return (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span><b className="text-navy">{time(s.starts_at)}</b> · {name(s.batch_id)}<span className="muted block text-xs">{s.title || "Class"} · {s.minutes} min</span></span>
                {s.cancelled_at ? <span className="pill bg-slate-100 text-slate-600">Cancelled</span>
                  : live ? <form action={startClass}><input type="hidden" name="batch_id" value={s.batch_id} /><input type="hidden" name="id" value={s.id} /><button className="btn !py-1.5">Start class</button></form>
                  : done && !taken.has(s.id) ? <Link href={open} className="btn-ghost !py-1.5">Take attendance</Link>
                  : done ? <span className="pill bg-emerald-50 text-emerald-700">Attendance taken</span>
                  : s.started_at ? <span className="pill bg-emerald-50 text-emerald-700">Started {time(s.started_at)}</span>
                  : <Link href={open} className="text-brand-600">Open</Link>}
              </li>);
          })}</ul> : <p className="muted mt-2 text-sm">No classes today.</p>}
          <p className="muted mt-2 text-xs">{later ? `Next: ${when(later.starts_at)} · ${name(later.batch_id)}.` : todays.length ? "" : "No classes coming up."} Start class works from {START_EARLY_MIN} minutes before; take attendance at the end.</p>
        </section>
        <section className="card">
          <h2 className="font-bold text-navy">Needs you</h2>
          {todo.length ? <ul className="mt-2 divide-y divide-line">{todo.map(([n, one, many, href, hint]) => (
            <li key={href + one}><Link href={href} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-brand-600">
              <span><b className="text-navy">{n}</b> {n === 1 ? one : many}{ids.length > 1 ? <span className="muted"> · {hint}</span> : null}</span><span className="text-brand-600">Open</span></Link></li>))}</ul>
            : <p className="muted mt-2 text-sm">Nothing waiting for you. All clear.</p>}
        </section>
      </div> : null}
      {ids.length ? <h2 className="mb-3 font-bold text-navy">Your batches</h2> : null}
      <div className="grid gap-4 lg:grid-cols-2">{(batches ?? []).map((b) => {
        const n = (next ?? []).find((s) => s.batch_id === b.id), r = toReview(b.id);
        return (
          <a key={b.id} href={`/trainer/batches/${b.id}`} className="card block transition hover:ring-2 hover:ring-brand/20">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">{b.courses?.title}</p>
            <p className="mt-1 text-lg font-bold text-navy">{b.name}</p>
            <p className="muted text-sm">{dayLabel(b.starts_on)}{b.ends_on ? ` to ${dayLabel(b.ends_on)}` : ""}{b.schedule ? ` · ${b.schedule}` : ""} · {count(b.id)} student{count(b.id) === 1 ? "" : "s"}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <span className="pill bg-mist text-navy">{n ? `Next class: ${when(n.starts_at)}` : "No upcoming class"}</span>
              {r ? <span className="pill bg-amber-50 text-amber-800">{r} to review</span> : null}
              {(() => { const n = (qs ?? []).filter((q) => q.batch_id === b.id).length; return n ? <span className="pill bg-amber-50 text-amber-800">{n} question{n === 1 ? "" : "s"} waiting</span> : null; })()}
            </div>
          </a>);
      })}</div>
      {!batches?.length ? <p className="muted card text-center">No batches assigned to you yet. The admin picks the trainer on each batch.</p> : null}
      {me || paid?.length ? <section className="card mt-6"><h2 className="font-bold text-navy">{monthLabel(month)} so far</h2>
        <p className="muted text-sm">Classes count when you press Start class or take attendance.</p>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Stat label="Classes held" value={me?.held ?? 0} hint={me ? `${hours(me.minutes)} taught` : undefined} />
          <Stat label="Started late" value={me?.late ?? 0} hint={`more than 10 minutes after the start`} />
          <Stat label="Not started" value={me?.missed ?? 0} hint={`${me?.cancelled ?? 0} cancelled`} />
          <Stat label="Class rating" value={me?.rating ? `${me.rating}/5` : "-"} hint={me?.ratings ? `from ${me.ratings} student rating${me.ratings === 1 ? "" : "s"}` : "students rate classes after them"} />
          <Stat label="Pay so far" value={me?.pay ? paise(me.pay) : "-"} hint={me?.unrated ? `${me.unrated} class${me.unrated === 1 ? "" : "es"} without a rate` : "at your batches' hourly rates"} />
        </div>
        {paid?.length ? <p className="muted mt-3 text-sm">Paid: {paid.map((p) => `${monthLabel(p.month)} ${paise(p.amount)} on ${dayLabel(p.paid_on)}`).join(" · ")}</p> : null}
      </section> : null}
    </>
  );
}
