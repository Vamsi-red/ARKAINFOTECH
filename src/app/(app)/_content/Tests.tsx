import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import Confirm from "@/components/app/Confirm";
import { addQuestion, createAssessment, deleteAssessment, deleteQuestion, publishAssessment, saveMarks, unpublishAssessment } from "@/app/actions/assessments";
import { niceDay } from "@/lib/hr";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Module } from "@/lib/catalog";

type Student = { student_id: string; profiles: { full_name: string; email: string | null } | null };
const pct = (score: number, max: number) => Math.round((score / max) * 100);
const ist = (d: string) => new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// The batch hub's Tests tab: online multiple-choice tests and offline exams, for admins and the batch's trainer.
export default async function Tests({ sb, batchId, courseId, students, open }: { sb: SupabaseClient<Database>; batchId: string; courseId: string; students: Student[]; open?: string }) {
  const [{ data: tests }, { data: course }, { data: mods }] = await Promise.all([
    sb.from("assessments").select("*").eq("batch_id", batchId).order("created_at"),
    createAdminClient().from("courses").select("syllabus").eq("id", courseId).maybeSingle(),
    createAdminClient().from("course_resources").select("module").eq("course_id", courseId).not("module", "is", null),
  ]);
  // module names for a module quiz: the lesson modules, then the syllabus
  const modules = [...new Set([...(mods ?? []).map((m) => m.module!), ...((Array.isArray(course?.syllabus) ? course.syllabus : []) as Module[]).map((m) => m.title)])];
  const ids = (tests ?? []).map((t) => t.id);
  const [{ data: qs }, { data: res }, { data: tries }] = ids.length ? await Promise.all([
    sb.from("assessment_questions").select("*").in("assessment_id", ids).order("sort_order").order("id"),
    sb.from("assessment_results").select("*").in("assessment_id", ids),
    sb.from("assessment_attempts").select("assessment_id, student_id").in("assessment_id", ids),
  ]) : [{ data: [] }, { data: [] }, { data: [] }];
  const bid = <input type="hidden" name="batch_id" value={batchId} />;
  const name = (s: Student) => s.profiles?.full_name || s.profiles?.email || "Student";
  return (
    <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
      <div className="space-y-4">{(tests ?? []).map((t) => {
        const questions = (qs ?? []).filter((q) => q.assessment_id === t.id), results = (res ?? []).filter((r) => r.assessment_id === t.id);
        const scored = results.filter((r) => r.score !== null && r.max_score), max = t.mode === "online" ? questions.reduce((a, q) => a + q.marks, 0) : t.max_marks ?? 0;
        const avg = scored.length ? Math.round(scored.reduce((a, r) => a + pct(Number(r.score), r.max_score!), 0) / scored.length) : null;
        const tid = <input type="hidden" name="assessment_id" value={t.id} />;
        return (
          <details key={t.id} id={`a-${t.id}`} className="card scroll-mt-6" open={open === t.id || !t.published_at}>
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2"><span className="font-bold text-navy">{t.title}</span>
              <span className="flex flex-wrap gap-2 text-xs">
                <span className="pill bg-mist text-slate-600">{t.mode === "online" ? `Online · ${questions.length} question${questions.length === 1 ? "" : "s"}` : "Offline exam"} · {max} marks</span>
                {t.due_on ? <span className="pill bg-mist text-slate-600">{t.mode === "online" ? "by" : "on"} {niceDay(t.due_on)}</span> : null}
                {t.published_at ? <span className="pill bg-mist text-slate-600">{scored.length}/{students.length} {t.mode === "online" ? "taken" : "marked"}{avg !== null ? ` · avg ${avg}%` : ""}</span> : <span className="pill bg-amber-50 text-amber-800">Draft</span>}</span></summary>
            {t.instructions ? <p className="mt-3 whitespace-pre-line text-sm text-slate-600">{t.instructions}</p> : null}
            <p className="muted mt-2 text-xs">{t.module ? `Module quiz: ${t.module} · ` : ""}Pass mark {t.pass_percent}%{t.minutes ? ` · ${t.minutes} minutes once started` : ""}{t.mode === "online" ? ` · ${t.attempts > 1 ? `${t.attempts} attempts, best counts` : "one attempt"}` : ""}</p>

            {t.mode === "online" ? <>
              <ol className="mt-3 space-y-3">{questions.map((q, i) => (
                <li key={q.id} className="rounded-lg bg-mist/60 p-3 text-sm">
                  <div className="flex justify-between gap-3"><p className="whitespace-pre-line font-semibold text-navy">{i + 1}. {q.prompt}</p><span className="shrink-0 text-xs text-slate-500">{q.marks} mark{q.marks === 1 ? "" : "s"}</span></div>
                  <ul className="mt-1 space-y-0.5">{q.options.map((o, j) => <li key={j} className={j === q.answer ? "font-semibold text-emerald-700" : "text-slate-600"}>{j === q.answer ? "✓ " : "○ "}{o}</li>)}</ul>
                  {q.explanation ? <p className="mt-1 text-xs text-slate-600"><b>Why:</b> {q.explanation}</p> : null}
                  {!t.published_at ? <form action={deleteQuestion} className="mt-1">{bid}{tid}<input type="hidden" name="id" value={q.id} /><button className="text-xs text-red-600 underline">Remove</button></form> : null}
                </li>))}</ol>
              {!t.published_at ? (
                <form action={addQuestion} className="mt-3 grid gap-3 border-t border-line pt-3 sm:grid-cols-[1fr_8rem_6rem]">{bid}{tid}
                  <label className="block sm:col-span-3"><span className="label">Question {questions.length + 1}</span><textarea className="input min-h-16" name="prompt" required maxLength={2000} /></label>
                  <label className="block sm:col-span-3"><span className="label">Type</span><select className="input" name="type" defaultValue="mcq"><option value="mcq">Multiple choice</option><option value="tf">True or False</option></select></label>
                  <label className="block sm:col-span-3"><span className="label">Options, one per line (2 to 6; not needed for True or False)</span><textarea className="input min-h-24" name="options" placeholder={"git push\ngit pull\ngit clone\ngit commit"} /></label>
                  <label className="block sm:col-span-3"><span className="label">Explanation (optional, shown with the answers)</span><textarea className="input min-h-16" name="explanation" maxLength={2000} placeholder="Why this answer is right" /></label>
                  <label className="block"><span className="label">Correct option number (True = 1, False = 2)</span><input className="input" name="answer" type="number" min={1} max={6} required /></label>
                  <label className="block"><span className="label">Marks</span><input className="input" name="marks" type="number" min={1} max={20} defaultValue={1} /></label>
                  <div className="self-end"><button className="btn-ghost w-full">Add</button></div>
                </form>) : null}
            </> : null}

            {t.mode === "online" && t.published_at ? (
              <div className="mt-3 overflow-x-auto border-t border-line pt-3"><table className="table"><thead><tr><th>Student</th><th>Score</th><th>Result</th><th>Submitted</th></tr></thead>
                <tbody>{students.map((s) => { const r = results.find((x) => x.student_id === s.student_id); const p = r?.score != null && r.max_score ? pct(Number(r.score), r.max_score) : null; return (
                  <tr key={s.student_id}><td>{name(s)}</td>
                    <td className="whitespace-nowrap">{p !== null ? <>{Number(r!.score)}/{r!.max_score} <span className="muted text-xs">({p}%)</span></> : "-"}</td>
                    <td>{p !== null ? <span className={`pill ${p >= t.pass_percent ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{p >= t.pass_percent ? "Passed" : "Not passed"}</span>
                      : r?.started_at ? <span className="pill bg-amber-50 text-amber-800">Started</span> : <span className="pill bg-mist text-slate-600">Not taken</span>}
                      {r?.late ? <span className="pill ml-1 bg-red-50 text-red-700">Over time</span> : null}
                      {(() => { const n = (tries ?? []).filter((x) => x.assessment_id === t.id && x.student_id === s.student_id).length; return n ? <span className="muted ml-1 text-xs">best of {n + 1}</span> : null; })()}</td>
                    <td className="whitespace-nowrap text-xs">{r?.submitted_at ? ist(r.submitted_at) : ""}</td></tr>); })}</tbody></table></div>
            ) : null}

            {t.mode === "offline" ? (
              <form action={saveMarks} className="mt-3 border-t border-line pt-3">{bid}{tid}
                <p className="mb-2 text-sm font-semibold text-navy">Marks out of {t.max_marks}</p>
                <ul className="divide-y divide-line">{students.map((s) => { const r = results.find((x) => x.student_id === s.student_id); const p = r?.score != null && r.max_score ? pct(Number(r.score), r.max_score) : null; return (
                  <li key={s.student_id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span>{name(s)}</span>
                    <span className="flex items-center gap-2">{p !== null ? <span className={`pill text-xs ${p >= t.pass_percent ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{p}%</span> : null}
                      <input className="input !h-9 w-24" name={`m_${s.student_id}`} type="number" min={0} max={t.max_marks ?? undefined} step="0.1" defaultValue={r?.score ?? ""} aria-label={`Marks for ${name(s)}`} /></span></li>); })}</ul>
                {students.length ? <button className="btn mt-3">Save marks</button> : <p className="muted">No students in this batch yet.</p>}
              </form>) : null}

            <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-line pt-3">
              {!t.published_at ? <form action={publishAssessment}>{bid}{tid}<button className="btn">Publish to students</button></form>
                : !results.length ? <form action={unpublishAssessment}>{bid}{tid}<button className="text-sm underline">Back to draft</button></form> : null}
              <form action={deleteAssessment}>{bid}{tid}<Confirm message={`Delete “${t.title}” and all its results?`} className="text-xs text-red-600 underline">Delete test</Confirm></form>
            </div>
          </details>);
      })}{!tests?.length ? <p className="muted card">No tests yet. Online tests are multiple choice or True/False and marked automatically; for a written or practical exam, create an offline exam and enter marks.</p> : null}</div>

      <form action={createAssessment} className="card h-fit space-y-3">{bid}
        <h2 className="font-bold text-navy">New test</h2>
        <label className="block"><span className="label">Type</span><select className="input" name="mode" defaultValue="online"><option value="online">Online test (marked automatically)</option><option value="offline">Offline exam (enter marks)</option></select></label>
        <label className="block"><span className="label">Title</span><input className="input" name="title" required minLength={3} maxLength={160} placeholder="e.g. Week 4 quiz: Docker basics" /></label>
        <label className="block"><span className="label">Instructions (optional)</span><textarea className="input min-h-20" name="instructions" maxLength={4000} /></label>
        <label className="block"><span className="label">Module (optional: a module quiz)</span><input className="input" name="module" list="test-modules" maxLength={120} placeholder="Shown at the end of that module's lessons" />
          <datalist id="test-modules">{modules.map((m) => <option key={m} value={m} />)}</datalist></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="label">Last day / exam date</span><input className="input" type="date" name="due_on" /></label>
          <label className="block"><span className="label">Pass mark %</span><input className="input" type="number" name="pass_percent" min={0} max={100} defaultValue={40} /></label>
          <label className="block"><span className="label">Time limit, minutes (online)</span><input className="input" type="number" name="minutes" min={1} max={300} placeholder="No limit" /></label>
          <label className="block"><span className="label">Total marks (offline)</span><input className="input" type="number" name="max_marks" min={1} max={1000} /></label>
          <label className="block"><span className="label">Attempts (online, best counts)</span><input className="input" type="number" name="attempts" min={1} max={5} defaultValue={1} /></label>
        </div>
        <button className="btn">Create</button>
      </form>
    </div>
  );
}
