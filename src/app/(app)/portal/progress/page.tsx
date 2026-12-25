import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty, PageTitle, Stat } from "@/components/app/ui";
import { batchProgress, completionRule } from "@/lib/progress";
import { progressOf } from "@/lib/progress-core";
import { lessonsOf } from "@/lib/lessons";
import { learningTime } from "@/lib/learning";
import { hm, WORK_STATUS } from "@/lib/lms-core";
import { todayIST } from "@/lib/enquiry-query";

export const metadata: Metadata = { title: "My progress" };
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const Bar = ({ value, cls = "bg-brand" }: { value: number; cls?: string }) => <div className="h-2 rounded-full bg-mist"><div className={`h-2 rounded-full ${cls}`} style={{ width: `${value}%` }} /></div>;

// Where a student stands: time spent learning and their streak, then each course by module, with tests, assignments and what's next.
export default async function MyProgress() {
  const { profile } = await requireStudent("/portal/progress");
  const sb = await createClient();
  const [{ data: enrolments }, time, rule] = await Promise.all([
    sb.from("enrolments").select("id, course_id, batch_id, certificate_code, courses(title, slug)").eq("student_id", profile.id).eq("status", "active").order("created_at", { ascending: false }),
    learningTime(sb, profile.id),
    completionRule(),
  ]);
  const today = todayIST();
  const courses = await Promise.all((enrolments ?? []).map(async (e) => {
    const [{ lessons, groups }, { data: seen }, prog, { data: tests }, { data: tasks }] = await Promise.all([
      lessonsOf(sb, e.course_id, e.batch_id),
      sb.from("lessons_watched").select("lesson").eq("student_id", profile.id).eq("course_id", e.course_id),
      e.batch_id ? batchProgress(sb, e.batch_id, [profile.id], rule.minAttendance).then((r) => r.progress.get(profile.id)!) : Promise.resolve(null),
      e.batch_id ? sb.from("assessments").select("id, title, mode, pass_percent, due_on").eq("batch_id", e.batch_id).not("published_at", "is", null).order("created_at") : Promise.resolve({ data: [] }),
      e.batch_id ? sb.from("assignments").select("id, title, due_on").eq("batch_id", e.batch_id).order("created_at") : Promise.resolve({ data: [] }),
    ]);
    const [{ data: results }, { data: subs }] = await Promise.all([
      tests?.length ? sb.from("assessment_results").select("assessment_id, score, max_score").eq("student_id", profile.id).in("assessment_id", tests.map((t) => t.id)).not("score", "is", null) : Promise.resolve({ data: [] }),
      tasks?.length ? sb.from("submissions").select("assignment_id, status").eq("student_id", profile.id).in("assignment_id", tasks.map((t) => t.id)) : Promise.resolve({ data: [] }),
    ]);
    const watched = new Set((seen ?? []).map((w) => w.lesson));
    // no batch yet: lessons are all there is
    const p = prog ?? progressOf({ held: [], present: new Set(), marked: new Set(), assignments: [], subs: new Map(), minAttendance: rule.minAttendance, lessons: { watched: lessons.filter((l) => watched.has(l.key)).length, total: lessons.length } });
    const status = new Map((subs ?? []).map((x) => [x.assignment_id, x.status]));
    const score = (id: string) => { const r = (results ?? []).find((x) => x.assessment_id === id); return r?.max_score ? pct(Number(r.score), r.max_score) : null; };
    const nextLesson = lessons.find((l) => !watched.has(l.key));
    const nextTask = (tasks ?? []).find((t) => status.get(t.id) !== "approved");
    const nextTest = (tests ?? []).find((t) => t.mode === "online" && score(t.id) === null && (!t.due_on || t.due_on >= today));
    return { e, lessons, groups, watched, p, tests: tests ?? [], tasks: tasks ?? [], status, score, nextLesson, nextTask, nextTest };
  }));
  const top = Math.max(...time.week.map((d) => d.seconds), 1);
  return (
    <>
      <PageTitle title="My progress" sub="How you're doing across your courses." />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Learning time" value={hm(time.total)} hint="Time on lessons, in all" />
        <Stat label="This week" value={hm(time.weekTotal)} hint="Last 7 days" />
        <Stat label="Streak" value={time.current ? `🔥 ${time.current} day${time.current === 1 ? "" : "s"}` : "0 days"} hint={`Best: ${time.best} day${time.best === 1 ? "" : "s"}`} />
        <Stat label="Lessons watched" value={courses.reduce((a, c) => a + c.lessons.filter((l) => c.watched.has(l.key)).length, 0)} hint={`of ${courses.reduce((a, c) => a + c.lessons.length, 0)}`} />
      </div>
      <section className="card mb-6"><h2 className="mb-3 font-bold text-navy">This week</h2>
        <div className="flex h-32 items-end gap-2">{time.week.map((d) => (
          <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span className="text-xs text-slate-500">{d.seconds ? hm(d.seconds) : ""}</span>
            <span className={`w-full rounded-t ${d.day === today ? "bg-navy" : "bg-brand/80"}`} style={{ height: `${Math.max(3, Math.round((d.seconds / top) * 80))}%`, opacity: d.seconds ? 1 : 0.25 }} />
            <span className={`text-xs ${d.day === today ? "font-semibold text-navy" : "text-slate-500"}`}>{d.day === today ? "Today" : weekday(d.day)}</span></div>))}</div>
        <p className="muted mt-2 text-xs">Counted while a lesson is open on your screen.</p>
      </section>
      {courses.length ? courses.map(({ e, groups, watched, p, tests, tasks, status, score, nextLesson, nextTask, nextTest }) => {
        const slug = e.courses?.slug, here = `/portal/courses/${slug}`;
        const state = e.certificate_code ? ["Completed", "bg-emerald-50 text-emerald-700"] : !e.batch_id ? ["Waiting for a batch", "bg-mist text-slate-600"] : p.missedTwo || (p.attendance !== null && p.attendance < rule.minAttendance) ? ["Needs attention", "bg-amber-50 text-amber-800"] : ["On track", "bg-sky-50 text-navy"];
        return (
          <section key={e.id} className="card mb-6">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-navy"><a className="hover:underline" href={here}>{e.courses?.title}</a></h2><span className={`pill ${state[1]}`}>{state[0]}</span></div>
            <div className="mt-3 flex items-center gap-3"><div className="flex-1"><Bar value={p.completion} cls="bg-navy" /></div><b className="text-navy">{p.completion}%</b></div>
            {p.taken || p.total || p.lessonsTotal ? <p className="muted mt-1 text-xs">Complete: the average of {[p.taken ? "attendance" : "", p.total ? "assignments approved" : "", p.lessonsTotal ? "lessons watched" : ""].filter(Boolean).join(", ")}.</p> : null}
            <p className="mt-3 rounded-lg bg-mist px-3 py-2 text-sm"><b>Next: </b>
              {nextLesson ? <a className="text-brand-600 underline" href={`${here}/watch?v=${nextLesson.key}`}>watch “{nextLesson.title}”</a>
                : nextTest ? <a className="text-brand-600 underline" href={`${here}/tests/${nextTest.id}`}>take the test “{nextTest.title}”</a>
                : nextTask ? <a className="text-brand-600 underline" href={`${here}#assignments`}>{status.get(nextTask.id) === "changes" ? "improve and resubmit" : status.has(nextTask.id) ? "wait for review of" : "submit"} “{nextTask.title}”</a>
                : e.certificate_code ? <a className="text-brand-600 underline" href={`/certificate/${e.certificate_code}`}>share your certificate</a>
                : !e.batch_id ? "we'll add you to a batch soon; classes and lessons show here then." : "you're all caught up 🎉"}</p>
            <div className="mt-4 grid gap-6 lg:grid-cols-3">
              <div><h3 className="label">Lessons by module</h3>
                {groups.length ? <ul className="space-y-2.5 text-sm">{groups.map((g) => { const n = g.lessons.filter((l) => watched.has(l.key)).length; return (
                  <li key={g.name}><div className="mb-1 flex justify-between gap-2"><span className="min-w-0 truncate">{g.name}</span><span className="shrink-0 text-slate-500">{n}/{g.lessons.length}</span></div><Bar value={pct(n, g.lessons.length)} /></li>); })}</ul>
                  : <p className="muted text-sm">No lessons yet.</p>}</div>
              <div><h3 className="label">Tests</h3>
                {tests.length ? <ul className="divide-y divide-line text-sm">{tests.map((t) => { const s = score(t.id); return (
                  <li key={t.id} className="flex justify-between gap-2 py-1.5"><span className="min-w-0 truncate">{t.title}</span>
                    {s === null ? <span className="shrink-0 text-slate-500">Not yet</span> : <span className={`shrink-0 font-semibold ${s >= t.pass_percent ? "text-emerald-700" : "text-red-600"}`}>{s}%</span>}</li>); })}</ul>
                  : <p className="muted text-sm">No tests yet.</p>}</div>
              <div><h3 className="label">Assignments</h3>
                {tasks.length ? <ul className="divide-y divide-line text-sm">{tasks.map((t) => { const st = status.get(t.id); return (
                  <li key={t.id} className="flex justify-between gap-2 py-1.5"><span className="min-w-0 truncate">{t.title}</span>
                    <span className={`pill shrink-0 text-xs ${st ? WORK_STATUS[st]?.cls : "bg-mist text-slate-500"}`}>{st ? WORK_STATUS[st]?.label : "Not started"}</span></li>); })}</ul>
                  : <p className="muted text-sm">No assignments yet.</p>}
                {p.taken ? <p className="mt-3 text-sm">Attendance <b className="text-navy">{p.attendance}%</b> <span className="muted">({p.attended}/{p.taken} classes)</span></p> : null}</div>
            </div>
          </section>);
      }) : <Empty>You are not enrolled in any course yet. <a className="font-semibold text-brand-600 underline" href="/portal/browse">Browse courses</a></Empty>}
    </>
  );
}
