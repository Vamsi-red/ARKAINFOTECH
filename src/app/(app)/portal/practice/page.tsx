import type { Metadata } from "next";
import Link from "next/link";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { practiceFor } from "@/lib/learning";
import { LEVELS, POINTS, pointsFor } from "@/lib/practice";
import { Empty, PageTitle, Stat } from "@/components/app/ui";

export const metadata: Metadata = { title: "Coding practice" };
const TONE: Record<string, string> = { easy: "bg-emerald-50 text-emerald-700", medium: "bg-amber-50 text-amber-800", hard: "bg-red-50 text-red-700" };

// Coding practice: problems for every student and for the student's courses, easiest first, with what they've solved.
export default async function Practice({ searchParams }: { searchParams: Promise<{ level?: string }> }) {
  const { profile } = await requireStudent("/portal/practice");
  const { level } = await searchParams, pick = LEVELS.find((l) => l === level);
  const [{ problems, courses }, { data: tries }] = await Promise.all([
    practiceFor(profile.id),
    (await createClient()).from("practice_solves").select("problem_id, passed, total, solved_at").eq("student_id", profile.id),
  ]);
  const mine = (id: string) => tries?.find((t) => t.problem_id === id);
  const all = problems.sort((a, b) => LEVELS.indexOf(a.level as never) - LEVELS.indexOf(b.level as never) || a.sort_order - b.sort_order || a.title.localeCompare(b.title));
  const shown = pick ? all.filter((p) => p.level === pick) : all, solved = all.filter((p) => mine(p.id)?.solved_at);
  return (
    <>
      <PageTitle title="Coding practice" sub="Solve problems in Python or JavaScript right here. Your code is checked against test cases, and each problem you solve adds points to your leaderboard."><a className="btn-ghost" href="/portal/console-lab">Console lab</a></PageTitle>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Solved" value={`${solved.length} of ${all.length}`} />
        <Stat label="Practice points" value={solved.reduce((n, p) => n + pointsFor(p.level), 0)} hint={`Easy ${POINTS.easy}, medium ${POINTS.medium}, hard ${POINTS.hard}`} />
        <Stat label="Tried, not solved yet" value={all.filter((p) => mine(p.id) && !mine(p.id)?.solved_at).length} />
      </div>
      <nav className="mb-4 flex flex-wrap gap-2 text-sm" aria-label="Level">{[undefined, ...LEVELS].map((l) => (
        <Link key={l ?? "all"} href={l ? `/portal/practice?level=${l}` : "/portal/practice"} aria-current={pick === l ? "page" : undefined}
          className={`rounded-full px-3 py-1.5 font-semibold capitalize ${pick === l ? "bg-navy text-white" : "bg-white text-slate-600 ring-1 ring-line hover:bg-mist"}`}>{l ?? "All"} ({l ? all.filter((p) => p.level === l).length : all.length})</Link>))}
      </nav>
      {!shown.length ? <Empty>No problems here yet.</Empty> : (
        <div className="card overflow-x-auto p-0"><table className="table">
          <thead><tr><th>Problem</th><th>Level</th><th>For</th><th>Status</th><th></th></tr></thead>
          <tbody>{shown.map((p) => {
            const t = mine(p.id);
            return (
              <tr key={p.id}>
                <td><Link href={`/portal/practice/${p.id}`} className="font-medium text-ink hover:underline">{p.title}</Link>{p.topic ? <span className="muted ml-2 text-xs">{p.topic}</span> : null}</td>
                <td><span className={`pill capitalize ${TONE[p.level]}`}>{p.level}</span></td>
                <td className="text-slate-500">{p.course_id ? courses.find((c) => c.id === p.course_id)?.title : "Everyone"}</td>
                <td>{t?.solved_at ? <span className="pill bg-emerald-50 text-emerald-700">Solved</span> : t ? <span className="pill bg-mist text-slate-600">{t.passed} of {t.total} tests</span> : <span className="muted text-xs">Not tried</span>}</td>
                <td><Link className={t?.solved_at ? "font-semibold text-brand-600 underline" : "btn !py-1.5"} href={`/portal/practice/${p.id}`}>{t?.solved_at ? "Open" : t ? "Continue" : "Solve"}</Link></td>
              </tr>);
          })}</tbody>
        </table></div>
      )}
    </>
  );
}
