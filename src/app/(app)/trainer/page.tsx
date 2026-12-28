import type { Metadata } from "next";
import { requireBatchArea } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageTitle, Stat, paise } from "@/components/app/ui";
import { todayIST } from "@/lib/enquiry-query";
import { monthLabel, nextMonthStart } from "@/lib/accounts";
import { hours, trainerReport } from "@/lib/trainer-report";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "My batches" };
const when = (d: string) => new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const nowIso = () => new Date().toISOString();

export default async function TrainerHome() {
  const { profile } = await requireBatchArea("/trainer");
  const sb = await createClient();
  const { data: batches } = await sb.from("batches").select("id, name, starts_on, ends_on, schedule, courses(title)").eq("trainer_id", profile.id).order("starts_on", { ascending: false });
  const ids = (batches ?? []).map((b) => b.id), now = nowIso();
  const month = todayIST().slice(0, 7);
  const [{ data: next }, { data: tasks }, { data: enrol }, { data: qs }] = ids.length ? await Promise.all([
    sb.from("class_sessions").select("batch_id, starts_at, meet_url, title").in("batch_id", ids).is("cancelled_at", null).gte("starts_at", now).order("starts_at"),
    sb.from("assignments").select("id, batch_id, submissions(status)").in("batch_id", ids),
    sb.from("enrolments").select("batch_id").in("batch_id", ids).eq("status", "active"),
    sb.from("tickets").select("batch_id").in("batch_id", ids).eq("status", "open"),
  ]) : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];
  const [[me], { data: paid }] = await Promise.all([
    trainerReport(`${month}-01T00:00:00+05:30`, `${nextMonthStart(month)}T00:00:00+05:30`, profile.id),
    sb.from("trainer_payouts").select("month, amount, paid_on").eq("trainer_id", profile.id).order("month", { ascending: false }).limit(3),
  ]);
  const count = (bid: string) => (enrol ?? []).filter((e) => e.batch_id === bid).length;
  const toReview = (bid: string) => (tasks ?? []).filter((t) => t.batch_id === bid).flatMap((t) => t.submissions).filter((s) => s.status === "submitted").length;
  return (
    <>
      <PageTitle title={`Hi ${(profile.full_name || "there").split(" ")[0]}`} sub="Your batches: take attendance, share class links and recordings, review assignments." />
      {me || paid?.length ? <section className="card mb-6"><h2 className="font-bold text-navy">{monthLabel(month)} so far</h2>
        <p className="muted text-sm">Press Start class when you begin (from 30 minutes before) and take attendance at the end; that&apos;s how your classes are counted.</p>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Stat label="Classes held" value={me?.held ?? 0} hint={me ? `${hours(me.minutes)} taught` : undefined} />
          <Stat label="Started late" value={me?.late ?? 0} hint={`more than 10 minutes after the start`} />
          <Stat label="Not started" value={me?.missed ?? 0} hint={`${me?.cancelled ?? 0} cancelled`} />
          <Stat label="Class rating" value={me?.rating ? `${me.rating}/5` : "-"} hint={me?.ratings ? `from ${me.ratings} student rating${me.ratings === 1 ? "" : "s"}` : "students rate classes after them"} />
          <Stat label="Pay so far" value={me?.pay ? paise(me.pay) : "-"} hint={me?.unrated ? `${me.unrated} class${me.unrated === 1 ? "" : "es"} without a rate` : "at your batches' hourly rates"} />
        </div>
        {paid?.length ? <p className="muted mt-3 text-sm">Paid: {paid.map((p) => `${monthLabel(p.month)} ${paise(p.amount)} on ${dayLabel(p.paid_on)}`).join(" · ")}</p> : null}
      </section> : null}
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
    </>
  );
}
