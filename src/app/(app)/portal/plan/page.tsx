import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { lessonsOf } from "@/lib/lessons";
import { accessOpen, addDays, lastDays, monthGrid, planPace, shiftMonth } from "@/lib/lms-core";
import { todayIST } from "@/lib/enquiry-query";
import { istTime, niceDay } from "@/lib/hr";
import { Flash, PageTitle } from "@/components/app/ui";
import { setTarget } from "@/app/actions/student";

export const metadata: Metadata = { title: "My plan" };
type Kind = "class" | "test" | "task" | "mock" | "fee" | "access" | "goal";
type Ev = { day: string; kind: Kind; text: string; href?: string };
const KIND: Record<Kind, [string, string]> = { class: ["Class", "bg-sky-500"], test: ["Test due", "bg-violet-500"], task: ["Assignment due", "bg-amber-500"], mock: ["Mock interview", "bg-indigo-500"], fee: ["Fee due", "bg-rose-500"], access: ["Access ends", "bg-slate-400"], goal: ["Your goal", "bg-brand"] };
const Dot = ({ k }: { k: Kind }) => <span aria-hidden="true" className={`inline-block size-2 shrink-0 rounded-full ${KIND[k][1]}`} />;

// The student's plan: for each course, a target finish date and the lessons to watch this week to get there,
// what's due in the next two weeks, and a month calendar of classes, deadlines and the days they studied.
export default async function Plan({ searchParams }: { searchParams: Promise<{ month?: string; ok?: string; error?: string }> }) {
  const [{ profile }, sp] = await Promise.all([requireStudent("/portal/plan"), searchParams]);
  const sb = await createClient(), today = todayIST();
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month ?? "") ? sp.month! : today.slice(0, 7), from = `${month}-01`, to = `${shiftMonth(month, 1)}-01`;
  const { data: ens } = await sb.from("enrolments").select("id, course_id, batch_id, access_until, target_on, completed_at, courses(title, slug)").eq("student_id", profile.id).eq("status", "active").order("created_at");
  const open = (ens ?? []).filter((e) => accessOpen(e.access_until, today)), batches = open.map((e) => e.batch_id).filter((b): b is string => !!b);
  const soon = addDays(today, 14), weekAgo = lastDays(today, 7)[0];
  const [{ data: seen }, { data: classes }, { data: tests }, { data: tasks }, { data: subs }, { data: mocks }, { data: dues }, { data: days }] = await Promise.all([
    sb.from("lessons_watched").select("course_id, lesson, at").eq("student_id", profile.id),
    batches.length ? sb.from("class_sessions").select("id, batch_id, starts_at, title").in("batch_id", batches).is("cancelled_at", null).gte("starts_at", `${from}T00:00:00+05:30`).lt("starts_at", `${to}T00:00:00+05:30`).order("starts_at") : Promise.resolve({ data: [] }),
    batches.length ? sb.from("assessments").select("id, batch_id, title, due_on").in("batch_id", batches).not("published_at", "is", null).not("due_on", "is", null).gte("due_on", today < from ? today : from).order("due_on") : Promise.resolve({ data: [] }),
    batches.length ? sb.from("assignments").select("id, batch_id, title, due_on").in("batch_id", batches).not("due_on", "is", null).gte("due_on", today < from ? today : from).order("due_on") : Promise.resolve({ data: [] }),
    sb.from("submissions").select("assignment_id, status").eq("student_id", profile.id),
    sb.from("mock_interviews").select("topic, at").eq("student_id", profile.id).eq("status", "scheduled"),
    sb.from("instalments").select("amount, due_on, courses(title)").eq("student_id", profile.id).is("payment_id", null).gte("due_on", from).lt("due_on", to),
    sb.from("learning_days").select("day").eq("student_id", profile.id).gt("seconds", 0).gte("day", from).lt("day", to),
  ]);
  const slugOf = (b: string) => open.find((e) => e.batch_id === b)?.courses?.slug ?? "";
  const done = (id: string) => (subs ?? []).some((s) => s.assignment_id === id && (s.status === "approved" || s.status === "submitted" || s.status === "reviewing"));
  const plans = await Promise.all(open.filter((e) => !e.completed_at).map(async (e) => {
    const { lessons } = await lessonsOf(sb, e.course_id, e.batch_id), mine = (seen ?? []).filter((s) => s.course_id === e.course_id);
    const left = lessons.filter((l) => !mine.some((s) => s.lesson === l.key)), pace = planPace(left.length, today, e.target_on);
    return { e, total: lessons.length, left, pace, thisWeek: mine.filter((s) => s.at.slice(0, 10) >= weekAgo).length };
  }));
  const ev: Ev[] = [
    ...(classes ?? []).map((c) => ({ day: new Date(c.starts_at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), kind: "class" as const, text: `${istTime(c.starts_at)} ${c.title || "Class"}`, href: "/portal/classes" })),
    ...(tests ?? []).map((t) => ({ day: t.due_on!, kind: "test" as const, text: `Test due: ${t.title}`, href: `/portal/courses/${slugOf(t.batch_id)}/tests/${t.id}` })),
    ...(tasks ?? []).filter((a) => !done(a.id)).map((a) => ({ day: a.due_on!, kind: "task" as const, text: `Assignment due: ${a.title}`, href: `/portal/courses/${slugOf(a.batch_id)}#assignments` })),
    ...(mocks ?? []).filter((m) => m.at).map((m) => ({ day: new Date(m.at!).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), kind: "mock" as const, text: `Mock interview ${istTime(m.at!)}: ${m.topic}`, href: "/portal/mock-interview" })),
    ...(dues ?? []).map((d) => ({ day: d.due_on, kind: "fee" as const, text: `Fee due: ₹${(d.amount / 100).toLocaleString("en-IN")} (${d.courses?.title})`, href: "/portal/payments" })),
    ...open.filter((e) => e.access_until).map((e) => ({ day: e.access_until!, kind: "access" as const, text: `Access ends: ${e.courses?.title}`, href: `/portal/courses/${e.courses?.slug}` })),
    ...open.filter((e) => e.target_on && !e.completed_at).map((e) => ({ day: e.target_on!, kind: "goal" as const, text: `Your goal: finish ${e.courses?.title}`, href: "/portal/plan" })),
  ];
  const inMonth = ev.filter((x) => x.day >= from && x.day < to).sort((a, b) => a.day.localeCompare(b.day));
  const upcoming = ev.filter((x) => x.day >= today && x.day <= soon && x.kind !== "class" && x.kind !== "goal").sort((a, b) => a.day.localeCompare(b.day));
  const studied = new Set((days ?? []).map((d) => d.day)), label = new Date(`${from}T12:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  return (
    <>
      <PageTitle title="My plan" sub="Set a date to finish each course and we'll tell you what to watch each week." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">{plans.length ? plans.map(({ e, total, left, pace, thisWeek }) => (
          <section key={e.id} className="card">
            <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="font-bold text-navy">{e.courses?.title}</h2><span className="muted text-sm">{total - left.length} of {total} lessons watched</span></div>
            {!total ? <p className="muted mt-2 text-sm">No lessons yet. They show here once your trainer adds them.</p>
              : !left.length ? <p className="mt-2 text-sm font-semibold text-emerald-700">✓ Every lesson watched. Finish the assignments and tests to complete the course.</p> : <>
              <p className="mt-2 text-sm">{e.target_on && e.target_on > today
                ? <>To finish by <b>{niceDay(e.target_on)}</b>, watch <b>{pace.perWeek} lesson{pace.perWeek === 1 ? "" : "s"} a week</b> ({pace.weeks} week{pace.weeks === 1 ? "" : "s"} left).</>
                : <>At {pace.perWeek} lesson{pace.perWeek === 1 ? "" : "s"} a week you&apos;d finish around <b>{niceDay(pace.finish)}</b>. Set your own date below.</>}
                {" "}<span className={thisWeek >= pace.perWeek ? "font-semibold text-emerald-700" : "text-slate-600"}>Last 7 days: {thisWeek} watched{thisWeek >= pace.perWeek ? " ✓ on track" : ""}.</span></p>
              <h3 className="label mt-4">Watch next</h3>
              <ol className="space-y-1 text-sm">{left.slice(0, pace.perWeek).map((l, i) => <li key={l.key}><a className="text-brand-600 underline" href={`/portal/courses/${e.courses?.slug}/watch?v=${l.key}`}>{i + 1}. {l.title}</a>{l.module ? <span className="muted"> · {l.module}</span> : null}</li>)}</ol></>}
            <form action={setTarget} className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-3"><input type="hidden" name="id" value={e.id} />
              <label><span className="label">I want to finish by</span><input className="input !w-auto" type="date" name="target_on" min={addDays(today, 1)} max={addDays(today, 730)} defaultValue={e.target_on ?? ""} /></label>
              <button className="btn-ghost !py-2">Save</button>{e.target_on ? <button className="text-xs text-slate-500 underline" name="clear" value="1">Clear</button> : null}</form>
          </section>)) : <p className="card muted text-sm">No courses in progress. <a className="text-brand-600 underline" href="/portal/browse">Browse courses</a></p>}</div>
        <section className="card h-fit"><h2 className="font-bold text-navy">Due in the next 2 weeks</h2>
          {upcoming.length ? <ul className="mt-2 divide-y divide-line text-sm">{upcoming.map((x, i) => <li key={i} className="flex items-center gap-3 py-2"><Dot k={x.kind} /><span className="min-w-0 flex-1">{x.href ? <a className="underline" href={x.href}>{x.text}</a> : x.text}</span><span className="shrink-0 text-slate-500">{x.day === today ? "Today" : niceDay(x.day)}</span></li>)}</ul>
            : <p className="muted mt-2 text-sm">Nothing due.</p>}</section>
      </div>

      <section id="calendar" className="card mt-6 scroll-mt-6">
        <div className="flex items-center justify-between gap-2"><h2 className="font-bold text-navy">{label}</h2>
          <div className="flex gap-2 text-sm"><a className="btn-ghost !px-3 !py-1.5" href={`/portal/plan?month=${shiftMonth(month, -1)}#calendar`} aria-label="Previous month">←</a>
            {month !== today.slice(0, 7) ? <a className="btn-ghost !px-3 !py-1.5" href="/portal/plan#calendar">Today</a> : null}
            <a className="btn-ghost !px-3 !py-1.5" href={`/portal/plan?month=${shiftMonth(month, 1)}#calendar`} aria-label="Next month">→</a></div></div>
        <table className="mt-3 w-full table-fixed border-collapse text-xs">
          <thead><tr>{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <th key={d} className="pb-1 text-center font-semibold text-slate-500">{d}</th>)}</tr></thead>
          <tbody>{monthGrid(month).map((w, i) => <tr key={i}>{w.map((d, j) => { const list = d ? inMonth.filter((x) => x.day === d) : []; return (
            <td key={j} className={`h-16 border border-line p-1 align-top sm:h-24 ${d === today ? "bg-sky-50" : ""}`}>{d ? <>
              <div className="flex items-center justify-between"><span className={d === today ? "font-bold text-navy" : "text-slate-500"}>{+d.slice(8)}</span>{studied.has(d) ? <span title="You studied" aria-label="You studied" className="size-1.5 rounded-full bg-emerald-500" /> : null}</div>
              <div className="mt-0.5 space-y-0.5">{list.slice(0, 3).map((x, k) => <p key={k} className="flex items-center gap-1 truncate" title={x.text}><Dot k={x.kind} /><span className="hidden truncate sm:inline">{x.text}</span><span className="sr-only sm:hidden">{x.text}</span></p>)}{list.length > 3 ? <p className="text-slate-500">+{list.length - 3}</p> : null}</div></> : null}</td>); })}</tr>)}</tbody>
        </table>
        <p className="muted mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">{(Object.keys(KIND) as Kind[]).map((k) => <span key={k} className="flex items-center gap-1.5"><Dot k={k} />{KIND[k][0]}</span>)}<span className="flex items-center gap-1.5"><span aria-hidden="true" className="inline-block size-1.5 rounded-full bg-emerald-500" />A day you studied</span></p>
        {inMonth.length ? <ul className="mt-4 divide-y divide-line border-t border-line text-sm">{inMonth.map((x, i) => <li key={i} className="flex gap-3 py-2"><span className="w-20 shrink-0 text-slate-500">{niceDay(x.day)}</span><span className="mt-1.5"><Dot k={x.kind} /></span>{x.href ? <a className="min-w-0 underline" href={x.href}>{x.text}</a> : <span>{x.text}</span>}</li>)}</ul>
          : <p className="muted mt-3 text-sm">Nothing this month.</p>}
      </section>
    </>
  );
}
