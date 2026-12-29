import type { Metadata } from "next";
import Link from "next/link";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { myCourses } from "@/lib/learning";
import { niceDay } from "@/lib/hr";
import { todayIST } from "@/lib/enquiry-query";
import { Empty, PageTitle } from "@/components/app/ui";

export const metadata: Metadata = { title: "Quizzes" };

// Tests and exams from every course (RLS shows students only published ones in their batch). Taking one happens on the test page.
export default async function Quizzes() {
  const { profile } = await requireStudent("/portal/quizzes");
  const sb = await createClient(), mine = await myCourses(sb, profile.id), today = todayIST();
  const batches = mine.flatMap((c) => (c.batch ? [c.batch] : []));
  const { data: tests } = batches.length ? await sb.from("assessments").select("id, batch_id, title, mode, due_on, minutes, pass_percent, max_marks").in("batch_id", batches).not("published_at", "is", null).order("due_on", { ascending: true, nullsFirst: false }) : { data: [] };
  const { data: results } = tests?.length ? await sb.from("assessment_results").select("assessment_id, started_at, score, max_score").eq("student_id", profile.id).in("assessment_id", tests.map((t) => t.id)) : { data: [] };
  return (
    <>
      <PageTitle title="Quizzes" sub="Online tests and exams from all your courses, with your scores." />
      {!tests?.length ? <Empty>No quizzes yet. Your trainer publishes them to your batch.</Empty> : (
        <div className="card overflow-x-auto p-0"><table className="table">
          <thead><tr><th>Quiz</th><th>Course</th><th>Details</th><th>Result</th><th></th></tr></thead>
          <tbody>{tests.map((t) => {
            const c = mine.find((m) => m.batch === t.batch_id), r = results?.find((x) => x.assessment_id === t.id), closed = !!t.due_on && t.due_on < today;
            const p = r?.score != null && r.max_score ? Math.round((Number(r.score) / r.max_score) * 100) : null;
            const href = `/portal/courses/${c?.slug}/tests/${t.id}`;
            return (
              <tr key={t.id}>
                <td className="font-medium text-ink">{t.title}</td><td>{c?.title}</td>
                <td className="text-slate-500">{t.mode === "online" ? `Online${t.minutes ? `, ${t.minutes} min` : ""}${t.due_on ? `, by ${niceDay(t.due_on)}` : ""}` : `Exam${t.due_on ? ` on ${niceDay(t.due_on)}` : ""}`} · pass {t.pass_percent}%</td>
                <td>{p !== null ? <span className={`pill ${p >= t.pass_percent ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{Number(r!.score)}/{r!.max_score} ({p}%)</span>
                  : t.mode === "offline" ? <span className="pill bg-mist text-slate-600">Marks not in yet</span>
                  : closed && !r?.started_at ? <span className="pill bg-mist text-slate-600">Missed</span> : <span className="pill bg-mist text-slate-500">Not taken</span>}</td>
                <td>{t.mode === "online" ? <Link className={p === null && !closed ? "btn !py-1.5" : "font-semibold text-brand-600 underline"} href={href}>{p !== null ? "Review" : r?.started_at ? "Continue" : closed ? "View" : "Start"}</Link> : null}</td>
              </tr>);
          })}</tbody>
        </table></div>
      )}
    </>
  );
}
