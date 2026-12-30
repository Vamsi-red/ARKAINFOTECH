import { referralCode, referralRule } from "@/lib/referrals";
import { siteUrl } from "@/lib/email";
import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty, Flash, PageTitle, Stat, Status, inr, paise, when } from "@/components/app/ui";
import { todayIST } from "@/lib/enquiry-query";
import { niceDay } from "@/lib/hr";
import { batchProgress, batchTests } from "@/lib/progress";
import { learningTime, recentLessons } from "@/lib/learning";
import { accessOpen, clock, hm } from "@/lib/lms-core";

import { lockedCourses } from "@/lib/register";
import { jobReady } from "@/lib/job-ready";
import LockedCourses from "./LockedCourses";
export const metadata: Metadata = { title: "Dashboard" };

const startOfToday = () => new Date(Date.now() - 3 * 3600e3).toISOString(); // include a class that started up to 3h ago

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ ok?: string; welcome?: string }> }) {
  const sp = await searchParams;
  const { profile } = await requireStudent();
  const locked = await lockedCourses(profile.id);
  const sb = await createClient();
  const today = todayIST();
  const [{ data: enrolments }, { data: payments }, { data: courses }, { data: dues }, { data: news }] = await Promise.all([
    sb.from("enrolments").select("*, courses(*), batches(name)").eq("student_id", profile.id).eq("status", "active").order("created_at", { ascending: false }),
    sb.from("payments").select("*, courses(title)").eq("student_id", profile.id).order("created_at", { ascending: false }).limit(5),
    sb.from("courses").select("*").eq("published", true).order("sort_order"),
    sb.from("instalments").select("amount, due_on").eq("student_id", profile.id).is("payment_id", null).order("due_on"),
    // RLS shows only what's meant for this student: everyone, their courses or their batches
    sb.from("announcements").select("id, title, body, created_at, courses(title), batches(name)").or(`until.is.null,until.gte.${today}`).order("created_at", { ascending: false }).limit(5),
  ]);
  const mine = new Set((enrolments ?? []).map((e) => e.course_id));
  const suggestions = (courses ?? []).filter((c) => !mine.has(c.id)).slice(0, 3);
  const batchIds = (enrolments ?? []).map((e) => e.batch_id).filter((b): b is string => !!b);
  const [{ data: next }, { data: tasks }, progress] = await Promise.all([
    batchIds.length ? sb.from("class_sessions").select("starts_at, minutes, title, meet_url, batch_id").in("batch_id", batchIds).is("cancelled_at", null).gte("starts_at", startOfToday()).order("starts_at").limit(1).maybeSingle() : Promise.resolve({ data: null }),
    batchIds.length ? sb.from("assignments").select("id, title, due_on, batch_id").in("batch_id", batchIds).order("due_on", { ascending: true, nullsFirst: false }) : Promise.resolve({ data: [] }),
    Promise.all(batchIds.map(async (b) => [b, (await batchProgress(sb, b, [profile.id])).progress.get(profile.id)!] as const)).then((r) => new Map(r)),
  ]);
  // online tests still to take: published (RLS), open, not submitted
  const [{ data: openTests }, testAvg] = await Promise.all([
    batchIds.length ? sb.from("assessments").select("id, title, due_on, batch_id").in("batch_id", batchIds).eq("mode", "online").not("published_at", "is", null).or(`due_on.is.null,due_on.gte.${today}`).order("due_on", { nullsFirst: false }) : Promise.resolve({ data: [] }),
    Promise.all(batchIds.map(async (b) => [b, (await batchTests(sb, b, [profile.id])).get(profile.id)!] as const)).then((r) => new Map(r)),
  ]);
  const { data: doneTests } = openTests?.length ? await sb.from("assessment_results").select("assessment_id").eq("student_id", profile.id).not("submitted_at", "is", null).in("assessment_id", openTests.map((t) => t.id)) : { data: [] };
  const testsTodo = (openTests ?? []).filter((t) => !(doneTests ?? []).some((d) => d.assessment_id === t.id));
  const { data: subs } = tasks?.length ? await sb.from("submissions").select("assignment_id, status").eq("student_id", profile.id).in("assignment_id", tasks.map((t) => t.id)) : { data: [] };
  const done = new Map((subs ?? []).map((s) => [s.assignment_id, s.status]));
  const todo = (tasks ?? []).filter((t) => !done.has(t.id) || done.get(t.id) === "changes"); // not handed in, or sent back for changes
  const courseOfBatch = (b: string) => (enrolments ?? []).find((e) => e.batch_id === b)?.courses;
  const taken = [...progress.values()].reduce((a, p) => a + p.taken, 0), attended = [...progress.values()].reduce((a, p) => a + p.attended, 0);
  const due = (dues ?? []).reduce((a, d) => a + d.amount, 0), overdue = (dues ?? []).filter((d) => d.due_on < today);
  const rule = await referralRule();
  const myCode = rule.enabled ? await referralCode({ id: profile.id, full_name: profile.full_name }, rule) : null;
  const { data: refs } = myCode ? await sb.from("referrals").select("reward, status").eq("referrer_id", profile.id) : { data: [] };
  const shareText = myCode ? `I'm learning at Arka Infotech. Use my code ${myCode} for ₹${rule.discount.toLocaleString("en-IN")} off any course: ${siteUrl()}/courses?code=${myCode}` : "";
  const nextCourse = next ? courseOfBatch(next.batch_id) : null;
  const [time, recent] = enrolments?.length ? await Promise.all([learningTime(sb, profile.id), recentLessons(sb, profile.id, [...mine], 5)]) : [null, []];
  const slugOf = (courseId: string) => (enrolments ?? []).find((e) => e.course_id === courseId)?.courses?.slug;
  const watchHref = (r: { course_id: string; lesson: string }) => `/portal/courses/${slugOf(r.course_id)}/watch?v=${r.lesson}`;
  const certs = (enrolments ?? []).filter((e) => e.certificate_code && e.courses);
  const ready = await jobReady(profile), nextStep = ready.steps.find((x) => !x.done);
  return (
    <>
      <PageTitle title={`Hi ${profile.full_name.split(" ")[0] || "there"}`} sub="Your learning at a glance." />
      <Flash ok={sp.welcome ? "Your account is ready. Pick a course to get started." : sp.ok} />
      {next ? (
        <a href={nextCourse ? `/portal/courses/${nextCourse.slug}` : "/portal/courses"} className="card mb-6 flex flex-wrap items-center justify-between gap-3 bg-brand text-white">
          <div><p className="text-xs font-semibold uppercase tracking-wide text-white/70">Next class</p>
            <p className="text-lg font-bold">{new Date(next.starts_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</p>
            <p className="text-sm text-white/80">{nextCourse?.title}{next.title ? ` · ${next.title}` : ""} · {next.minutes} min</p></div>
          <span className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-navy">{next.meet_url ? "Open class page" : "Details"}</span>
        </a>
      ) : null}

      {time ? (
        <div className="mb-6 grid gap-4 lg:grid-cols-[1.5fr_1fr]">
          {recent.length ? <section className="card">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Continue learning</p>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0"><p className="text-lg font-bold text-navy">{recent[0].title}</p>
                <p className="muted text-sm">{(enrolments ?? []).find((e) => e.course_id === recent[0].course_id)?.courses?.title}{recent[0].position > 3 ? ` · stopped at ${clock(recent[0].position)}` : ""}</p></div>
              <a className="btn" href={watchHref(recent[0])}>Continue →</a></div>
            {recent.length > 1 ? <><p className="label mt-4">Recently watched</p>
              <ul className="divide-y divide-line text-sm">{recent.slice(1).map((r) => <li key={r.lesson} className="flex justify-between gap-3 py-2"><a className="min-w-0 truncate text-navy hover:underline" href={watchHref(r)}>{r.title}</a><span className="shrink-0 text-xs text-slate-500">{when(r.at)}</span></li>)}</ul></> : null}
          </section> : <section className="card"><p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Start learning</p>
            <p className="mt-1 text-sm text-slate-600">Open a course and press <b>Watch lessons</b>. We&apos;ll remember where you stop, so you can carry on from here.</p></section>}
          <a href="/portal/progress" className="card block transition hover:ring-brand">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Your week</p>
            <p className="mt-1 text-lg font-bold text-navy">{hm(time.weekTotal)} learning{time.current ? <span className="ml-2 text-base">{time.current}-day streak</span> : null}</p>
            <div className="mt-3 flex h-16 items-end gap-1.5" aria-hidden="true">{time.week.map((d) => <span key={d.day} className="flex-1 rounded-t bg-brand/80" style={{ height: `${Math.max(4, Math.round((d.seconds / Math.max(...time.week.map((w) => w.seconds), 1)) * 100))}%`, opacity: d.seconds ? 1 : 0.25 }} />)}</div>
            <p className="muted mt-2 text-xs">{time.current ? "Watch a lesson each day to keep it going." : "Watch a lesson today to start a streak."} See your progress →</p>
          </a>
        </div>
      ) : null}

      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Active courses" value={enrolments?.length ?? 0} hint={batchIds.length < (enrolments?.length ?? 0) ? `${(enrolments?.length ?? 0) - batchIds.length} waiting for a batch` : undefined} />
        <Stat label="Attendance" value={taken ? `${Math.round((attended / taken) * 100)}%` : "-"} hint={taken ? `${attended} of ${taken} classes` : "Shows once classes are marked"} />
        <Stat label="To do" value={todo.length + testsTodo.length ? <a href="#todo" className="hover:underline">{todo.length + testsTodo.length}</a> : 0}
          hint={todo.length + testsTodo.length ? [todo.length ? `${todo.length} assignment${todo.length === 1 ? "" : "s"}` : "", testsTodo.length ? `${testsTodo.length} test${testsTodo.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ") : tasks?.length ? "All handed in" : "Nothing set yet"} />
        <Stat label="Fee due" value={<a href="/portal/payments" className="whitespace-nowrap hover:underline">{paise(due)}</a>}
          hint={overdue.length ? <b className="text-red-600">{paise(overdue.reduce((a, d) => a + d.amount, 0))} overdue</b> : dues?.length ? `Next: ${niceDay(dues[0].due_on)}` : "All paid"} />
      </div>

      <section className="card mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Job-ready score</p>
            <p className="text-lg font-bold text-navy">{ready.score}%<span className="ml-2 text-sm font-normal text-slate-500">{ready.steps.filter((x) => x.done).length} of {ready.steps.length} steps done</span></p></div>
          {nextStep ? <a className="btn-ghost" href={nextStep.href}>Next: {nextStep.label}</a> : <span className="pill bg-emerald-50 text-emerald-700">You&apos;re ready to apply</span>}
        </div>
        <div className="mt-3 h-2 rounded-full bg-mist"><div className="h-2 rounded-full bg-brand" style={{ width: `${ready.score}%` }} /></div>
        <ul className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">{ready.steps.map((x) => (
          <li key={x.label} className="flex items-start gap-2">
            <svg viewBox="0 0 20 20" className={`mt-0.5 h-4 w-4 shrink-0 ${x.done ? "text-emerald-600" : "text-slate-300"}`} aria-hidden="true">{x.done ? <><circle cx="10" cy="10" r="10" fill="currentColor" /><path d="M5.5 10.5l3 3 6-6.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></> : <circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" strokeWidth="2" />}</svg>
            <span className="min-w-0">{x.done ? <span className="text-slate-500">{x.label}</span> : <a className="font-medium text-navy hover:underline" href={x.href}>{x.label}</a>}
              <span className="sr-only">{x.done ? " (done)" : " (to do)"}</span>{x.done ? null : <span className="muted block text-xs">{x.hint}</span>}</span></li>))}</ul>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3 text-sm">
          {([["/portal/resume", "Resume builder"], ["/portal/ats-checker", "ATS checker"], ["/portal/ai-mentor", "AI mentor"], ["/portal/mock-interview", "Mock interview"], ["/portal/practice", "Coding practice"], ["/portal/console-lab", "Console lab"]] as const).map(([href, label]) => (
            <a key={href} href={href} className="rounded-md px-2.5 py-1 font-medium text-navy ring-1 ring-line hover:bg-mist">{label}</a>))}
        </div>
      </section>

      {news?.length ? (
        <section className="card mb-6"><h2 className="mb-3 font-bold text-navy">Announcements</h2>
          <ul className="divide-y divide-line">{news.map((n) => (
            <li key={n.id} className="py-3 first:pt-0 last:pb-0"><p className="font-semibold text-navy">{n.title}</p>
              <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{n.body}</p>
              <p className="muted mt-1 text-xs">{when(n.created_at)}{n.courses ? ` · ${n.courses.title}` : n.batches ? ` · ${n.batches.name}` : ""}</p></li>))}</ul>
        </section>
      ) : null}

      {myCode ? (
        <section className="card mb-6 flex flex-wrap items-center justify-between gap-4">
          <div><p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Refer a friend</p>
            <p className="mt-1 text-sm text-slate-600">Friends get <b>₹{rule.discount.toLocaleString("en-IN")} off</b> with your code; you earn <b>₹{rule.reward.toLocaleString("en-IN")}</b> for each friend who joins.</p>
            <p className="mt-2 font-mono text-2xl font-bold tracking-wider text-navy">{myCode}</p>
            {refs?.length ? <p className="muted text-xs">{refs.length} friend{refs.length === 1 ? "" : "s"} joined · {paise(refs.reduce((a, r) => a + r.reward, 0))} earned ({paise(refs.filter((r) => r.status === "paid").reduce((a, r) => a + r.reward, 0))} paid)</p> : null}</div>
          <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener">Share on WhatsApp</a>
        </section>
      ) : null}

      <h2 className="mb-3 text-lg font-bold text-navy">My courses</h2>
      <LockedCourses locked={locked} />
      {enrolments?.length ? (
        <div className="mb-10 grid gap-4 md:grid-cols-2">
          {enrolments.map((e) => { const p = e.batch_id ? progress.get(e.batch_id) : undefined; return e.courses && (
            <a key={e.id} href={`/portal/courses/${e.courses.slug}`} className="card flex gap-4 transition hover:ring-brand">
              {e.courses.image_url ? <img src={e.courses.image_url.replace(/w=\d+/, "w=300")} alt="" className="h-20 w-24 shrink-0 rounded-lg object-cover" /> : null}
              <div className="min-w-0 flex-1"><p className="font-semibold text-navy">{e.courses.title}</p>
                <p className="muted mt-1">{e.batches ? e.batches.name : "We'll add you to a batch soon"}</p>
                {e.access_until ? (accessOpen(e.access_until, today) ? <p className="muted text-xs">Access until {niceDay(e.access_until)}</p> : <p className="mt-1 text-sm font-semibold text-amber-700">Access ended · Renew →</p>) : null}
                {!accessOpen(e.access_until, today) ? null : p ? <div className="mt-2"><div className="flex justify-between text-xs text-slate-600"><span>Progress</span><span>{p.completion}%</span></div>
                  <div className="mt-1 h-2 rounded-full bg-mist"><div className="h-2 rounded-full bg-brand" style={{ width: `${p.completion}%` }} /></div>
                  <p className="muted mt-1 text-xs">Attendance {p.attendance ?? "-"}{p.attendance == null ? "" : "%"} · {p.approved} of {p.total} assignments approved{(() => { const x = testAvg.get(e.batch_id!); return x?.taken ? ` · tests avg ${x.avg}%` : ""; })()}</p></div>
                  : <p className="mt-2 text-sm font-semibold text-brand-600">Open course →</p>}</div>
            </a>); })}
        </div>
      ) : locked.length ? null : <div className="mb-10"><Empty>You are not enrolled in any course yet. <a className="font-semibold text-brand-600 underline" href="/portal/browse">Browse courses</a></Empty></div>}

      {certs.length ? <section className="card mb-10"><h2 className="mb-3 font-bold text-navy">Certificates</h2>
        <ul className="divide-y divide-line">{certs.map((e) => <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"><span className="font-semibold text-navy">{e.courses!.title}</span>
          <a className="text-brand-600 underline" href={`/certificate/${e.certificate_code}`} target="_blank" rel="noopener">View &amp; share</a></li>)}</ul></section> : null}

      {todo.length + testsTodo.length ? <section id="todo" className="card mb-10 scroll-mt-6"><h2 className="mb-3 font-bold text-navy">To do</h2>
        <ul className="divide-y divide-line">{testsTodo.map((t) => { const c = courseOfBatch(t.batch_id); return (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
            <span><span className="pill mr-2 bg-sky-50 text-navy">Test</span><a className="font-semibold text-navy hover:underline" href={`/portal/courses/${c?.slug}/tests/${t.id}`}>{t.title}</a> <span className="text-slate-500">· {c?.title}</span></span>
            <span className="text-slate-500">{t.due_on ? `By ${niceDay(t.due_on)}` : "No last date"}</span></li>); })}
        {todo.map((t) => { const c = courseOfBatch(t.batch_id); return (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
            <span><span className="pill mr-2 bg-mist text-slate-600">Assignment</span><a className="font-semibold text-navy hover:underline" href={`/portal/courses/${c?.slug}#assignments`}>{t.title}</a> <span className="text-slate-500">· {c?.title}</span>
              {done.get(t.id) === "changes" ? <span className="pill ml-2 bg-amber-50 text-amber-800">needs improvement</span> : null}</span>
            <span className={t.due_on && t.due_on < today ? "font-semibold text-red-600" : "text-slate-500"}>{t.due_on ? `Due ${niceDay(t.due_on)}` : "No due date"}</span></li>); })}</ul>
      </section> : null}

      {suggestions.length ? <>
        <h2 className="mb-3 text-lg font-bold text-navy">Recommended for you</h2>
        <div className="mb-10 grid gap-4 md:grid-cols-3">{suggestions.map((c) => (
          <div key={c.id} className="card flex flex-col"><p className="font-semibold text-navy">{c.title}</p><p className="muted mt-1 flex-1">{c.summary}</p>
            <div className="mt-4 flex items-center justify-between"><b>{inr(c.fee)}</b><a className="btn" href={`/checkout/${c.slug}`}>Buy now</a></div></div>
        ))}</div></> : null}

      {payments?.length ? <>
        <h2 className="mb-3 text-lg font-bold text-navy">Recent payments</h2>
        <div className="card overflow-x-auto p-0"><table className="table"><thead><tr><th>Date</th><th>Course</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>{payments.map((p) => <tr key={p.id}><td>{when(p.created_at)}</td><td>{p.courses?.title}</td><td>{paise(p.amount)}</td><td><Status s={p.status} /></td></tr>)}</tbody></table></div></> : null}
    </>
  );
}
