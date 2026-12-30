import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { openProblem } from "@/lib/learning";
import { pointsFor, type Lang, type Test } from "@/lib/practice";
import PracticeSolver from "@/components/app/PracticeSolver";

export const metadata: Metadata = { title: "Coding practice" };
const TONE: Record<string, string> = { easy: "bg-emerald-50 text-emerald-700", medium: "bg-amber-50 text-amber-800", hard: "bg-red-50 text-red-700" };

// One problem: what it asks, the sample tests with their answers, and the editor. Hidden tests reach the browser as inputs only.
export default async function Problem({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { profile } = await requireStudent(`/portal/practice/${id}`);
  const p = await openProblem(profile.id, id);
  if (!p) notFound();
  const { data: last } = await (await createClient()).from("practice_solves").select("language, code, passed, total, solved_at").eq("problem_id", p.id).eq("student_id", profile.id).maybeSingle();
  const tests = p.tests as Test[], samples = tests.filter((t) => t.sample);
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/portal/practice" className="text-brand-600 underline">Coding practice</Link></p>
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_1.25fr]">
        <section className="card space-y-4">
          <div>
            <h1 className="text-xl font-bold text-navy">{p.title}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm"><span className={`pill capitalize ${TONE[p.level]}`}>{p.level}</span>{p.topic ? <span className="muted">{p.topic}</span> : null}
              <span className="muted">{pointsFor(p.level)} points</span>{last?.solved_at ? <span className="pill bg-emerald-50 text-emerald-700">Solved</span> : null}</p>
          </div>
          <p className="whitespace-pre-line leading-relaxed text-slate-700">{p.body}</p>
          {samples.map((t, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-2">
              <div><p className="label">Sample input {samples.length > 1 ? i + 1 : ""}</p><pre className="overflow-x-auto rounded-lg bg-mist p-3 font-mono text-[13px]">{t.in || " "}</pre></div>
              <div><p className="label">Expected output</p><pre className="overflow-x-auto rounded-lg bg-mist p-3 font-mono text-[13px]">{t.out}</pre></div>
            </div>))}
          <p className="muted text-xs">Your code reads the input with input() and prints the answer (print in Python, console.log in JavaScript). Submit runs it on {tests.length} test{tests.length === 1 ? "" : "s"}{tests.length > samples.length ? `, ${tests.length - samples.length} of them hidden` : ""}.</p>
        </section>
        <PracticeSolver id={p.id} starter={p.starter as Partial<Record<Lang, string>>} saved={last ? { lang: last.language as Lang, code: last.code } : null}
          samples={samples} inputs={tests.map((t) => t.in)} sampleAt={tests.flatMap((t, i) => (t.sample ? [i] : []))} solved={!!last?.solved_at} points={pointsFor(p.level)} />
      </div>
    </>
  );
}
