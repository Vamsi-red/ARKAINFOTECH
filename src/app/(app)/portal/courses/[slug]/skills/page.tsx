import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lessonsOf } from "@/lib/lessons";
import { accessOpen, lessonsWatchedAll, pctOf } from "@/lib/lms-core";
import { todayIST } from "@/lib/enquiry-query";
import { Flash, PageTitle, when } from "@/components/app/ui";
import { takeSkillCheck } from "@/app/actions/revision";

export const metadata: Metadata = { title: "Skill check" };
type Scores = Record<string, [number, number]>;

// Skill check: once before the course and once at the end; each skill's score before and after.
export default async function Skills({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const { profile } = await requireStudent(`/portal/courses/${slug}/skills`);
  const sb = await createClient(), today = todayIST();
  const { data: course } = await sb.from("courses").select("id, title").eq("slug", slug).maybeSingle();
  if (!course) notFound();
  const { data: e } = await sb.from("enrolments").select("batch_id, access_until, completed_at").eq("course_id", course.id).eq("student_id", profile.id).eq("status", "active").maybeSingle();
  if (!e) notFound();
  if (!accessOpen(e.access_until, today)) redirect(`/portal/courses/${slug}`);
  const [{ data: qs }, { data: checks }, { keys }, { data: seen }] = await Promise.all([
    createAdminClient().from("skill_questions").select("id, skill, prompt, options").eq("course_id", course.id).order("sort_order").order("created_at"), // never the answers
    sb.from("skill_checks").select("kind, scores, right_count, total, taken_at").eq("student_id", profile.id).eq("course_id", course.id),
    lessonsOf(sb, course.id, e.batch_id),
    sb.from("lessons_watched").select("lesson").eq("student_id", profile.id).eq("course_id", course.id),
  ]);
  const before = checks?.find((c) => c.kind === "before"), after = checks?.find((c) => c.kind === "after");
  const finished = !!e.completed_at || lessonsWatchedAll(keys, (seen ?? []).map((s) => s.lesson)), due = !before ? "before" : !after && finished ? "after" : null;
  const b = (before?.scores ?? {}) as Scores, a = (after?.scores ?? {}) as Scores, skills = [...new Set([...(qs ?? []).map((q) => q.skill), ...Object.keys(b), ...Object.keys(a)])].filter((k) => k in b || k in a); // in question order
  const overall = (c?: { right_count: number; total: number }) => (c ? Math.round((c.right_count / c.total) * 100) : null);
  const Bar = ({ v, tone }: { v: number | null; tone: string }) => <div className="h-2 flex-1 rounded-full bg-mist"><div className={`h-2 rounded-full ${tone}`} style={{ width: `${v ?? 0}%` }} /></div>;
  return (
    <>
      <PageTitle title={`Skill check: ${course.title}`} sub={<a className="underline" href={`/portal/courses/${slug}`}>← Back to the course</a>} />
      <Flash ok={sp.ok} error={sp.error} />
      {!qs?.length ? <p className="card muted text-sm">There&apos;s no skill check for this course yet.</p> : <>
        {before ? (
          <section className="card mb-6"><h2 className="font-bold text-navy">{after ? "How far you've come" : "Where you started"}</h2>
            <p className="muted text-sm">Before: {overall(before)}% ({when(before.taken_at)}){after ? <> · After: <b className="text-emerald-700">{overall(after)}%</b> ({when(after.taken_at)})</> : null}</p>
            <ul className="mt-4 space-y-3 text-sm">{skills.map((s) => { const x = pctOf(b[s]), y = pctOf(a[s]); return (
              <li key={s}><div className="mb-1 flex justify-between gap-2"><span className="font-semibold">{s}</span><span className="text-slate-600">{x ?? "-"}%{after ? <> → <b className="text-emerald-700">{y ?? "-"}%</b>{x !== null && y !== null && y > x ? ` (+${y - x})` : ""}</> : null}</span></div>
                <div className="flex items-center gap-2"><span className="w-12 text-xs text-slate-500">Before</span><Bar v={x} tone="bg-slate-400" /></div>
                {after ? <div className="mt-1 flex items-center gap-2"><span className="w-12 text-xs text-slate-500">After</span><Bar v={y} tone="bg-emerald-500" /></div> : null}</li>); })}</ul>
            {!after && !finished ? <p className="muted mt-4 text-sm">Take it again when you&apos;ve finished the course (every lesson watched) to see how much each skill grew.</p> : null}
          </section>) : null}
        {due ? (
          <form action={takeSkillCheck} className="card space-y-5"><input type="hidden" name="slug" value={slug} /><input type="hidden" name="kind" value={due} />
            <div><h2 className="font-bold text-navy">{due === "before" ? "Before you start" : "Final skill check"}</h2>
              <p className="muted text-sm">{qs.length} questions, about {Math.max(2, Math.round(qs.length / 2))} minutes. {due === "before" ? "It doesn't count toward anything: it's so you can see how much you learn. Pick your best guess." : "The same skills as at the start. Let's see how far you've come."}</p></div>
            {qs.map((q, i) => (
              <fieldset key={q.id} className="border-t border-line pt-4"><legend className="text-sm font-semibold text-navy"><span className="pill mr-1 bg-mist text-slate-600">{q.skill}</span>{i + 1}. {q.prompt}</legend>
                <div className="mt-2 space-y-1.5">{q.options.map((o, j) => <label key={j} className="flex items-start gap-2 text-sm"><input type="radio" name={`q-${q.id}`} value={j} required className="mt-1" />{o}</label>)}</div></fieldset>))}
            <button className="btn">Submit</button>
          </form>) : null}
      </>}
    </>
  );
}
