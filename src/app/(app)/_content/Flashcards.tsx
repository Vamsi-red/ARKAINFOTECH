import { createAdminClient } from "@/lib/supabase/admin";
import Confirm from "@/components/app/Confirm";
import { addCard, addPracticeProblem, addSkillQuestion, removeCaptions, removeCard, removePracticeProblem, removeSkillQuestion, setCaptions } from "@/app/actions/revision";
import type { Test } from "@/lib/practice";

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

// Coding practice problems for a course (course editor and a batch's Materials tab). everyone: the viewer is an admin or
// content editor, who can also add problems for every student and sees those in a fold below.
export async function PracticeProblems({ courseId, back, everyone }: { courseId: string; back: string; everyone: boolean }) {
  const db = createAdminClient(), cols = "id, course_id, title, level, topic, tests";
  const [{ data: mine }, { data: all }] = await Promise.all([
    db.from("practice_problems").select(cols).eq("course_id", courseId).order("sort_order").order("created_at"),
    everyone ? db.from("practice_problems").select(cols).is("course_id", null).order("sort_order").order("created_at") : Promise.resolve({ data: [] }),
  ]);
  const hidden = <><input type="hidden" name="course_id" value={courseId} /><input type="hidden" name="back" value={back} /></>;
  const list = (ps: typeof mine) => <ul className="divide-y divide-line">{(ps ?? []).map((p) => {
    const tests = p.tests as Test[];
    return (
      <li key={p.id} className="flex items-start justify-between gap-4 px-5 py-3 text-sm"><div className="min-w-0"><p><b className="text-navy">{p.title}</b> <span className="pill ml-1 bg-mist capitalize text-slate-600">{p.level}</span>{p.topic ? <span className="muted ml-2 text-xs">{p.topic}</span> : null}</p>
        <p className="muted mt-0.5 text-xs">{tests.length} test{tests.length === 1 ? "" : "s"}, {tests.filter((t) => t.sample).length} shown as samples</p></div>
        <form action={removePracticeProblem}>{hidden}<input type="hidden" name="id" value={p.id} /><Confirm message="Remove this problem? Students lose the points they got for it." className="text-xs text-red-600 underline">Remove</Confirm></form></li>);
  })}</ul>;
  return (
    <section id="practice" className="mt-10 scroll-mt-6">
      <h2 className="mb-1 text-lg font-bold text-navy">Coding practice ({mine?.length ?? 0} problem{mine?.length === 1 ? "" : "s"})</h2>
      <p className="muted mb-4">Problems students on the course solve in Python or JavaScript under Coding practice. Their code reads each test&apos;s input with input() and must print the expected output; solving one adds 10, 20 or 30 points (easy, medium, hard) to their leaderboard.</p>
      <div className="grid gap-6 xl:grid-cols-[1fr_1.3fr]">
        <div className="space-y-4">
          <div className="card p-0">{mine?.length ? list(mine) : <p className="muted p-5 text-sm">No problems for this course yet.</p>}</div>
          {everyone && all?.length ? <details className="card p-0"><summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-navy">Problems for every student ({all.length})</summary>{list(all)}</details> : null}
        </div>
        <form action={addPracticeProblem} className="card h-fit space-y-3">{hidden}
          <p className="font-semibold text-navy">Add a problem</p>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
            <label className="block"><span className="label">Title</span><input className="input" name="title" required minLength={3} maxLength={120} placeholder="e.g. Count log levels" /></label>
            <label className="block"><span className="label">Level</span><select className="input" name="level" defaultValue="easy"><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label>
            <label className="block"><span className="label">Topic</span><input className="input sm:!w-32" name="topic" maxLength={60} placeholder="e.g. Loops" /></label>
          </div>
          <label className="block"><span className="label">What it asks (say exactly what the input looks like and what to print)</span><textarea className="input min-h-28" name="body" required minLength={10} maxLength={5000} /></label>
          <details><summary className="cursor-pointer text-sm font-semibold text-navy">Starting code (optional)</summary>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <label className="block"><span className="label">Python</span><textarea className="input min-h-20 font-mono text-xs" name="starter_python" maxLength={5000} placeholder={"n = int(input())\n"} /></label>
              <label className="block"><span className="label">JavaScript</span><textarea className="input min-h-20 font-mono text-xs" name="starter_javascript" maxLength={5000} placeholder={"const n = Number(input());\n"} /></label>
            </div></details>
          <div>
            <p className="label">Tests (up to 8; leave the rest empty). Samples are shown to students with their answers, the others stay hidden.</p>
            <div className="space-y-2">{Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="grid items-start gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <textarea className="input min-h-14 font-mono text-xs" name={`t${i}_in`} maxLength={10000} placeholder={`Test ${i + 1} input`} aria-label={`Test ${i + 1} input`} />
                <textarea className="input min-h-14 font-mono text-xs" name={`t${i}_out`} maxLength={10000} placeholder={`Test ${i + 1} expected output`} aria-label={`Test ${i + 1} expected output`} />
                <label className="flex items-center gap-1.5 pt-2 text-xs"><input type="checkbox" name={`t${i}_sample`} defaultChecked={i < 2} /> Sample</label>
              </div>))}</div>
          </div>
          {everyone ? <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="everyone" value="1" className="mt-0.5" /> For every student, not just this course</label> : null}
          <button className="btn">Add problem</button>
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
