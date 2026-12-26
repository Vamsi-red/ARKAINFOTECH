import { createAdminClient } from "@/lib/supabase/admin";
import Confirm from "@/components/app/Confirm";
import { addCard, addSkillQuestion, removeCaptions, removeCard, removeSkillQuestion, setCaptions } from "@/app/actions/revision";

// Flashcards for a course: on the course editor (editors, admins) and a batch's Materials tab (its trainer).
// The page around it has already checked the person may edit the course; the actions check again.
export default async function Flashcards({ courseId, modules, back }: { courseId: string; modules: string[]; back: string }) {
  const { data: cards } = await createAdminClient().from("flashcards").select("id, module, front, back").eq("course_id", courseId).order("module", { nullsFirst: true }).order("created_at");
  const hidden = <><input type="hidden" name="course_id" value={courseId} /><input type="hidden" name="back" value={back} /></>;
  return (
    <section id="flashcards" className="mt-10 scroll-mt-6">
      <h2 className="mb-1 text-lg font-bold text-navy">Flashcards ({cards?.length ?? 0})</h2>
      <p className="muted mb-4">A question and its answer. Students on the course revise them in revision mode; cards they know come back less often.</p>
      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <div className="card p-0">{cards?.length ? <ul className="divide-y divide-line">{cards.map((c) => (
          <li key={c.id} className="flex items-start justify-between gap-4 px-5 py-3 text-sm"><div className="min-w-0"><p className="font-semibold text-navy">{c.front}</p>
            <p className="mt-0.5 whitespace-pre-line text-slate-600">{c.back}</p>{c.module ? <p className="muted mt-1 text-xs">{c.module}</p> : null}</div>
            <form action={removeCard}>{hidden}<input type="hidden" name="id" value={c.id} /><Confirm message="Remove this card?" className="text-xs text-red-600 underline">Remove</Confirm></form></li>))}</ul>
          : <p className="muted p-5 text-sm">No cards yet. Add the commands, terms and ideas students should remember.</p>}</div>
        <form action={addCard} className="card h-fit space-y-3">{hidden}
          <p className="font-semibold text-navy">Add a card</p>
          <label className="block"><span className="label">Question (front)</span><input className="input" name="front" required maxLength={300} placeholder="e.g. Which command lists running containers?" /></label>
          <label className="block"><span className="label">Answer (back)</span><textarea className="input min-h-16" name="back_text" required maxLength={1000} placeholder="docker ps" /></label>
          <label className="block"><span className="label">Module (optional)</span><input className="input" name="module" list="card-modules" maxLength={120} />
            <datalist id="card-modules">{modules.map((m) => <option key={m} value={m} />)}</datalist></label>
          <button className="btn">Add card</button>
        </form>
      </div>
    </section>
  );
}

// Skill check questions for a course (course editor): each on one of the course's skills, multiple choice.
export async function SkillQuestions({ courseId, skills, back }: { courseId: string; skills: string[]; back: string }) {
  const { data: qs } = await createAdminClient().from("skill_questions").select("id, skill, prompt, options, answer").eq("course_id", courseId).order("sort_order").order("created_at");
  const hidden = <><input type="hidden" name="course_id" value={courseId} /><input type="hidden" name="back" value={back} /></>;
  const by = [...new Set((qs ?? []).map((q) => q.skill))];
  return (
    <section id="skill-check" className="mt-10 scroll-mt-6">
      <h2 className="mb-1 text-lg font-bold text-navy">Skill check ({qs?.length ?? 0} questions)</h2>
      <p className="muted mb-4">Students take it before they start and again at the end, and see how much each skill grew. Aim for 2 to 4 questions per skill. {by.length ? `Skills covered: ${by.join(", ")}.` : ""}</p>
      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <div className="card p-0">{qs?.length ? <ol className="divide-y divide-line">{qs.map((q, i) => (
          <li key={q.id} className="flex items-start justify-between gap-4 px-5 py-3 text-sm"><div className="min-w-0"><p><span className="pill mr-1 bg-mist text-slate-600">{q.skill}</span><b className="text-navy">{i + 1}. {q.prompt}</b></p>
            <ul className="mt-1 space-y-0.5">{q.options.map((o, j) => <li key={j} className={j === q.answer ? "font-semibold text-emerald-700" : "text-slate-600"}>{j === q.answer ? "✓ " : "· "}{o}</li>)}</ul></div>
            <form action={removeSkillQuestion}>{hidden}<input type="hidden" name="id" value={q.id} /><Confirm message="Remove this question? Results already taken are kept." className="text-xs text-red-600 underline">Remove</Confirm></form></li>))}</ol>
          : <p className="muted p-5 text-sm">No questions yet.{skills.length ? "" : " Add the course's skills above first (they show on the course page and certificate)."}</p>}</div>
        <form action={addSkillQuestion} className="card h-fit space-y-3">{hidden}
          <p className="font-semibold text-navy">Add a question</p>
          <label className="block"><span className="label">Skill</span><input className="input" name="skill" required maxLength={80} list="skill-list" placeholder={skills[0] ?? "e.g. Docker"} />
            <datalist id="skill-list">{skills.map((s) => <option key={s} value={s} />)}</datalist></label>
          <label className="block"><span className="label">Question</span><textarea className="input min-h-16" name="prompt" required maxLength={500} /></label>
          <label className="block"><span className="label">Options, one per line (2 to 6)</span><textarea className="input min-h-24 font-mono text-xs" name="options" required /></label>
          <label className="block"><span className="label">Right option (its number)</span><input className="input !w-24" name="answer" type="number" min={1} max={6} required defaultValue={1} /></label>
          <button className="btn">Add question</button>
        </form>
      </div>
    </section>
  );
}

// Subtitles for one video (course editor rows and a batch's materials): upload a .vtt or .srt file, replace or remove it.
export function Captions({ id, on, back }: { id: string; on: boolean; back: string }) {
  const hidden = <><input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={back} /></>;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span className="text-slate-600">Subtitles: {on ? <b className="text-emerald-700">on</b> : "none"}</span>
      <form action={setCaptions} className="flex flex-wrap items-center gap-2">{hidden}
        <input type="file" name="file" accept=".vtt,.srt" required className="max-w-56 text-xs" aria-label="Subtitle file (.vtt or .srt)" /><button className="underline">{on ? "Replace" : "Upload"}</button></form>
      {on ? <form action={removeCaptions}>{hidden}<Confirm message="Remove the subtitles from this video?" className="text-red-600 underline">Remove subtitles</Confirm></form> : null}
    </div>
  );
}
