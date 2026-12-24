import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Flash, PageTitle } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import Countdown from "@/components/app/Countdown";
import { startTest, submitTest } from "@/app/actions/assessments";
import { todayIST } from "@/lib/enquiry-query";
import { niceDay } from "@/lib/hr";

export const metadata: Metadata = { title: "Test" };

// One online test: start it, answer it (against the clock if it has a time limit), then see the score.
// Questions are read on the server and shown without the correct answers; answers appear only in the review after the test closes.
export default async function TakeTest({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ slug, id }, sp] = await Promise.all([params, searchParams]);
  const { profile } = await requireStudent(`/portal/courses/${slug}/tests/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = createAdminClient();
  const { data: t } = await db.from("assessments").select("*, batches(courses(title, slug))").eq("id", id).not("published_at", "is", null).eq("mode", "online").maybeSingle();
  if (!t) notFound();
  const [{ data: e }, { data: r }, { data: qs }] = await Promise.all([
    db.from("enrolments").select("id").eq("batch_id", t.batch_id).eq("student_id", profile.id).eq("status", "active").maybeSingle(),
    db.from("assessment_results").select("*").eq("assessment_id", id).eq("student_id", profile.id).maybeSingle(),
    db.from("assessment_questions").select("id, prompt, options, answer, marks").eq("assessment_id", id).order("sort_order").order("id"),
  ]);
  if (!e) notFound();
  const course = t.batches?.courses, back = `/portal/courses/${course?.slug ?? slug}`;
  const total = (qs ?? []).reduce((a, q) => a + q.marks, 0), closed = !!t.due_on && t.due_on < todayIST();
  const head = <>
    <p className="mb-2 text-sm"><a className="font-semibold text-brand-600 underline" href={`${back}#tests`}>← {course?.title ?? "Course"}</a></p>
    <PageTitle title={t.title} sub={`${qs?.length ?? 0} question${qs?.length === 1 ? "" : "s"} · ${total} marks · pass ${t.pass_percent}%${t.minutes ? ` · ${t.minutes} minutes` : ""}${t.due_on ? ` · ${closed ? "closed" : "open until"} ${niceDay(t.due_on)}` : ""}`} />
    <Flash ok={sp.ok} error={sp.error} />
  </>;

  // not started
  if (!r?.started_at) return <>{head}
    <section className="card max-w-2xl space-y-3">
      {t.instructions ? <p className="whitespace-pre-line text-sm text-slate-700">{t.instructions}</p> : null}
      <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600"><li>You get one attempt.</li>{t.minutes ? <li>The clock starts when you press Start and doesn&apos;t stop if you leave the page. At zero your answers are submitted.</li> : null}<li>You&apos;ll see your score right after you submit.</li></ul>
      {closed ? <p className="font-semibold text-red-600">This test closed on {niceDay(t.due_on!)}.</p>
        : <form action={startTest}><input type="hidden" name="assessment_id" value={t.id} /><button className="btn">Start test</button></form>}
    </section></>;

  // answering
  if (!r.submitted_at) {
    const endsAt = t.minutes ? Date.parse(r.started_at) + t.minutes * 60_000 : null;
    return <>{head}
      {endsAt ? <Countdown endsAt={endsAt} formId="test" /> : null}
      <form id="test" action={submitTest} className="max-w-3xl space-y-4"><input type="hidden" name="assessment_id" value={t.id} />
        {(qs ?? []).map((q, i) => (
          <fieldset key={q.id} className="card">
            <legend className="sr-only">Question {i + 1}</legend>
            <div className="flex justify-between gap-3"><p className="whitespace-pre-line font-semibold text-navy">{i + 1}. {q.prompt}</p><span className="shrink-0 text-xs text-slate-500">{q.marks} mark{q.marks === 1 ? "" : "s"}</span></div>
            <div className="mt-3 space-y-2">{q.options.map((o, j) => (
              <label key={j} className="flex cursor-pointer items-start gap-3 rounded-lg p-2 text-sm ring-1 ring-line has-[:checked]:bg-mist has-[:checked]:ring-navy">
                <input type="radio" name={`q_${q.id}`} value={j} className="mt-0.5" /><span>{o}</span></label>))}</div>
          </fieldset>))}
        <Confirm message="Submit your answers? You can't change them after this." className="btn">Submit answers</Confirm>
      </form></>;
  }

  // done
  const p = r.score != null && r.max_score ? Math.round((Number(r.score) / r.max_score) * 100) : 0;
  const review = closed || !t.due_on;
  return <>{head}
    <section className="card mb-6 max-w-3xl">
      <p className="text-3xl font-bold text-navy">{Number(r.score)}/{r.max_score} <span className="text-lg text-slate-500">({p}%)</span></p>
      <p className={`mt-1 font-semibold ${p >= t.pass_percent ? "text-emerald-700" : "text-red-600"}`}>{p >= t.pass_percent ? "Passed" : `Not passed (pass mark ${t.pass_percent}%)`}</p>
      {r.late ? <p className="muted mt-1 text-xs">Submitted after the time limit; your trainer can see this.</p> : null}
      {!review ? <p className="muted mt-3 text-sm">The correct answers will show here after {niceDay(t.due_on!)}, when the test closes for everyone.</p> : null}
    </section>
    {review ? <ol className="max-w-3xl space-y-4">{(qs ?? []).map((q, i) => { const mine = r.answers?.[i] ?? -1; return (
      <li key={q.id} className="card">
        <div className="flex justify-between gap-3"><p className="whitespace-pre-line font-semibold text-navy">{i + 1}. {q.prompt}</p>
          <span className={`shrink-0 text-xs font-semibold ${mine === q.answer ? "text-emerald-700" : "text-red-600"}`}>{mine === q.answer ? `+${q.marks}` : mine < 0 ? "Not answered" : "0"}</span></div>
        <ul className="mt-2 space-y-1 text-sm">{q.options.map((o, j) => (
          <li key={j} className={j === q.answer ? "font-semibold text-emerald-700" : j === mine ? "text-red-600 line-through" : "text-slate-600"}>{j === q.answer ? "✓ " : j === mine ? "✗ " : "○ "}{o}{j === mine ? " (your answer)" : ""}</li>))}</ul>
      </li>); })}</ol> : null}
  </>;
}
