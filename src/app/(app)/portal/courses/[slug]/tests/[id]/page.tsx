import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Flash, PageTitle } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import Countdown from "@/components/app/Countdown";
import { startTest, submitTest } from "@/app/actions/assessments";
import { todayIST } from "@/lib/enquiry-query";
import { niceDay } from "@/lib/hr";
import { accessOpen } from "@/lib/lms-core";

export const metadata: Metadata = { title: "Test" };

// One online test: start it, answer it (against the clock if it has a time limit), then see the score.
// Questions are read on the server and shown without the correct answers; answers and explanations appear in the review
// once the test closes (or, with no last date, once every attempt is used). With retakes the best attempt counts.
export default async function TakeTest({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ slug, id }, sp] = await Promise.all([params, searchParams]);
  const { profile } = await requireStudent(`/portal/courses/${slug}/tests/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = createAdminClient();
  const { data: t } = await db.from("assessments").select("*, batches(courses(title, slug))").eq("id", id).not("published_at", "is", null).eq("mode", "online").maybeSingle();
  if (!t) notFound();
  const [{ data: e }, { data: r }, { data: qs }, { data: tries }] = await Promise.all([
    db.from("enrolments").select("id, access_until").eq("batch_id", t.batch_id).eq("student_id", profile.id).eq("status", "active").maybeSingle(),
    db.from("assessment_results").select("*").eq("assessment_id", id).eq("student_id", profile.id).maybeSingle(),
    db.from("assessment_questions").select("id, prompt, options, answer, marks, explanation").eq("assessment_id", id).order("sort_order").order("id"),
    db.from("assessment_attempts").select("id, score, max_score, late, submitted_at").eq("assessment_id", id).eq("student_id", profile.id),
  ]);
  if (!e) notFound();
  if (!accessOpen(e.access_until, todayIST())) redirect(`/portal/courses/${slug}`); // access ended: renew first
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
      <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600"><li>{t.attempts > 1 ? `You get ${t.attempts} attempts; your best score counts.` : "You get one attempt."}</li>{t.minutes ? <li>The clock starts when you press Start and doesn&apos;t stop if you leave the page. At zero your answers are submitted.</li> : null}<li>You&apos;ll see your score right after you submit.</li></ul>
      {closed ? <p className="font-semibold text-red-600">This test closed on {niceDay(t.due_on!)}.</p>
        : <form action={startTest}><input type="hidden" name="assessment_id" value={t.id} /><button className="btn">Start test</button></form>}
    </section></>;

  // answering (a first attempt, or a retake with its own clock)
  if (!r.submitted_at || r.retake_started_at) {
    const started = r.retake_started_at ?? r.started_at;
    const endsAt = t.minutes ? Date.parse(started) + t.minutes * 60_000 : null;
    return <>{head}
      {r.retake_started_at ? <p className="mb-4 max-w-3xl rounded-xl bg-sky-50 px-4 py-3 text-sm text-navy ring-1 ring-sky-200">Attempt {2 + (tries?.length ?? 0)} of {t.attempts}. Your best score so far ({Number(r.score)}/{r.max_score}) stays unless you beat it.</p> : null}
      {endsAt ? <Countdown endsAt={endsAt} formId="test" /> : null}
      <form id="test" action={submitTest} className="max-w-3xl space-y-4"><input type="hidden" name="assessment_id" value={t.id} />
        {(qs ?? []).map((q, i) => (
          <fieldset key={q.id} className="card">
            <legend className="sr-only">Question {i + 1}</legend>
            <div className="flex justify-between gap-3"><p className="whitespace-pre-line font-semibold text-navy">{i + 1}. {q.prompt}</p><span className="shrink-0 text-xs text-slate-500">{q.marks} mark{q.marks === 1 ? "" : "s"}</span></div>
            <div className="mt-3 space-y-2">{q.options.map((o, j) => (
              <label key={j} className="flex cursor-pointer items-start gap-3 rounded-lg p-2 text-sm ring-1 ring-line has-[:checked]:bg-mist has-[:checked]:ring-brand">
                <input type="radio" name={`q_${q.id}`} value={j} className="mt-0.5" /><span>{o}</span></label>))}</div>
          </fieldset>))}
        <Confirm message="Submit your answers? You can't change them after this." className="btn">Submit answers</Confirm>
      </form></>;
  }

  // done
  const p = r.score != null && r.max_score ? Math.round((Number(r.score) / r.max_score) * 100) : 0;
  const used = 1 + (tries?.length ?? 0), left = closed ? 0 : t.attempts - used;
  const review = closed || (!t.due_on && left <= 0); // answers stay hidden while they can still retake
  const history = [{ id: "best", score: r.score, max_score: r.max_score, late: r.late, submitted_at: r.submitted_at!, best: true }, ...(tries ?? []).map((x) => ({ ...x, best: false }))]
    .sort((a, b) => a.submitted_at.localeCompare(b.submitted_at));
  return <>{head}
    <section className="card mb-6 max-w-3xl">
      <p className="text-3xl font-bold text-navy">{Number(r.score)}/{r.max_score} <span className="text-lg text-slate-500">({p}%)</span></p>
      <p className={`mt-1 font-semibold ${p >= t.pass_percent ? "text-emerald-700" : "text-red-600"}`}>{p >= t.pass_percent ? "Passed" : `Not passed (pass mark ${t.pass_percent}%)`}</p>
      {r.late ? <p className="muted mt-1 text-xs">Submitted after the time limit; your trainer can see this.</p> : null}
      {t.attempts > 1 ? <p className="muted mt-1 text-sm">{used > 1 ? "Your best attempt. " : ""}{used} of {t.attempts} attempts used.</p> : null}
      {left > 0 ? <form action={startTest} className="mt-4"><input type="hidden" name="assessment_id" value={t.id} /><Confirm message={`Start attempt ${used + 1} of ${t.attempts}? Your best score stays unless you beat it.`} className="btn">Retake the test</Confirm></form> : null}
      {!review ? <p className="muted mt-3 text-sm">{left > 0 ? "The correct answers and explanations show here once you've used your attempts" + (t.due_on ? ` or the test closes on ${niceDay(t.due_on)}.` : ".") : `The correct answers will show here after ${niceDay(t.due_on!)}, when the test closes for everyone.`}</p> : null}
      {history.length > 1 ? <table className="table mt-4 text-sm"><thead><tr><th>Attempt</th><th>Score</th><th>Submitted</th></tr></thead>
        <tbody>{history.map((h, n) => <tr key={h.id}><td>{n + 1}{h.best ? <span className="pill ml-2 bg-emerald-50 text-emerald-700">Best</span> : null}</td>
          <td>{Number(h.score)}/{h.max_score} ({h.max_score ? Math.round((Number(h.score) / h.max_score) * 100) : 0}%){h.late ? " · over time" : ""}</td>
          <td className="whitespace-nowrap">{new Date(h.submitted_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</td></tr>)}</tbody></table> : null}
    </section>
    {review ? <ol className="max-w-3xl space-y-4">{(qs ?? []).map((q, i) => { const mine = r.answers?.[i] ?? -1; return (
      <li key={q.id} className="card">
        <div className="flex justify-between gap-3"><p className="whitespace-pre-line font-semibold text-navy">{i + 1}. {q.prompt}</p>
          <span className={`shrink-0 text-xs font-semibold ${mine === q.answer ? "text-emerald-700" : "text-red-600"}`}>{mine === q.answer ? `+${q.marks}` : mine < 0 ? "Not answered" : "0"}</span></div>
        <ul className="mt-2 space-y-1 text-sm">{q.options.map((o, j) => (
          <li key={j} className={j === q.answer ? "font-semibold text-emerald-700" : j === mine ? "text-red-600 line-through" : "text-slate-600"}>{j === q.answer ? "✓ " : j === mine ? "✗ " : "○ "}{o}{j === mine ? " (your answer)" : ""}</li>))}</ul>
        {q.explanation ? <p className="mt-3 whitespace-pre-line rounded-lg bg-mist p-3 text-sm text-slate-700"><b>Why:</b> {q.explanation}</p> : null}
      </li>); })}</ol> : null}
  </>;
}
