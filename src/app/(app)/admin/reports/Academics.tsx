import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { allRows } from "@/lib/accounts";
import { todayIST } from "@/lib/enquiry-query";
import { batchProgress, batchTests, completionRule } from "@/lib/progress";
import { Stat } from "@/components/app/ui";
import { hours, trainerReport } from "@/lib/trainer-report";
import { dayLabel } from "@/lib/periods";

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, x) => a + x, 0) / xs.length) : null);
const pc = (n: number | null) => (n === null ? "-" : `${n}%`);

// Every batch that ran in the period (started, and not finished before it began): attendance, assignments, tests, certificates, who's at risk.
// Then each course: students, new in the period, certificates and rating.
// Admin → Reports → Academics; with `trainer`, the same report for one trainer's own batches (Trainer → Reports).
export default async function Academics({ sb, from, trainer }: { sb: SupabaseClient<Database>; from: string; trainer?: string }) {
  const today = todayIST(), fromDay = from.slice(0, 10), area = trainer ? "/trainer" : "/admin";
  let bq = sb.from("batches").select("id, name, starts_on, ends_on, course_id, courses(title), profiles!batches_trainer_id_fkey(full_name)").lte("starts_on", today).or(`ends_on.is.null,ends_on.gte.${fromDay}`).order("starts_on", { ascending: false });
  if (trainer) bq = bq.eq("trainer_id", trainer);
  const [{ data: batches }, allEnrols, { data: reviews }, { data: allCourses }, rule] = await Promise.all([
    bq,
    allRows((a, b) => sb.from("enrolments").select("course_id, batch_id, student_id, status, completed_at, created_at").order("id").range(a, b)),
    sb.from("testimonials").select("course_id, rating").not("student_id", "is", null).not("rating", "is", null),
    sb.from("courses").select("id, title, published").order("sort_order"),
    completionRule(),
  ]);
  const mine = new Set((batches ?? []).map((b) => b.id)), enrols = trainer ? allEnrols.filter((e) => e.batch_id && mine.has(e.batch_id)) : allEnrols;
  const courses = trainer ? (allCourses ?? []).filter((c) => (batches ?? []).some((b) => b.course_id === c.id)) : allCourses;
  const trainers = await trainerReport(from, new Date(Date.parse(`${today}T00:00:00+05:30`) + 864e5).toISOString(), trainer);
  const active = enrols.filter((e) => e.status === "active");
  const rows = await Promise.all((batches ?? []).map(async (b) => {
    const ids = active.filter((e) => e.batch_id === b.id).map((e) => e.student_id);
    const [{ progress, held }, tests] = await Promise.all([batchProgress(sb, b.id, ids, rule.minAttendance), batchTests(sb, b.id, ids)]);
    const ps = [...progress.values()], ts = [...tests.values()];
    const total = ps.reduce((a, p) => a + p.total, 0), approved = ps.reduce((a, p) => a + p.approved, 0);
    return {
      b, students: ids.length, held, running: !b.ends_on || b.ends_on >= today,
      attendance: avg(ps.map((p) => p.attendance).filter((x): x is number => x !== null)),
      assignments: total ? Math.round((approved / total) * 100) : null,
      tests: avg(ts.map((t) => t.avg).filter((x): x is number => x !== null)),
      certs: active.filter((e) => e.batch_id === b.id && e.completed_at).length, atRisk: ps.filter((p) => p.missedTwo).length,
    };
  }));
  const running = rows.filter((r) => r.running);
  const certs = enrols.filter((e) => e.completed_at && e.completed_at >= from).length, risk = rows.reduce((a, r) => a + r.atRisk, 0);
  const byCourse = (courses ?? []).map((c) => {
    const xs = enrols.filter((e) => e.course_id === c.id), r = (reviews ?? []).filter((x) => x.course_id === c.id);
    return { c, active: xs.filter((e) => e.status === "active").length, fresh: xs.filter((e) => e.created_at >= from).length, waiting: xs.filter((e) => e.status === "active" && !e.batch_id).length,
      done: xs.filter((e) => e.completed_at).length, all: xs.length, rating: r.length ? (r.reduce((a, x) => a + (x.rating ?? 0), 0) / r.length).toFixed(1) : null, reviews: r.length };
  }).filter((x) => x.all || x.c.published);
  return (
    <>
      <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Active students" value={new Set(active.map((e) => e.student_id)).size} hint={trainer ? "in your batches" : `${active.filter((e) => !e.batch_id).length} enrolments waiting for a batch`} />
        <Stat label="Batches running" value={running.length} hint={`${running.reduce((a, r) => a + r.students, 0)} students in them`} />
        <Stat label="Attendance" value={pc(avg(running.map((r) => r.attendance).filter((x): x is number => x !== null)))} hint="Average across running batches" />
        <Stat label="Certificates" value={certs} hint={`Earned in this period · ${risk} student${risk === 1 ? "" : "s"} at risk`} />
      </div>
      <section className="card mb-6 overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">Batches</h2>
        {rows.length ? <table className="table mt-2"><thead><tr><th>Batch</th>{trainer ? null : <th>Trainer</th>}<th>Students</th><th>Classes held</th><th>Attendance</th><th>Assignments approved</th><th>Tests average</th><th>Certificates</th><th>At risk</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.b.id}>
            <td><a className="font-semibold text-navy underline-offset-4 hover:underline" href={`${area}/batches/${r.b.id}`}>{r.b.courses?.title} · {r.b.name}</a><p className="muted text-xs">{dayLabel(r.b.starts_on)} → {r.b.ends_on ? dayLabel(r.b.ends_on) : "open"}{r.running ? "" : " · finished"}</p></td>
            {trainer ? null : <td className="text-sm">{r.b.profiles?.full_name ?? "-"}</td>}<td>{r.students}</td><td>{r.held}</td>
            <td className={r.attendance !== null && r.attendance < rule.minAttendance ? "font-semibold text-red-600" : undefined}>{pc(r.attendance)}</td>
            <td>{pc(r.assignments)}</td><td>{pc(r.tests)}</td><td>{r.certs}</td>
            <td>{r.atRisk ? <a className="font-semibold text-red-600 underline" href={`${area}/batches/${r.b.id}`}>{r.atRisk}</a> : 0}</td></tr>)}</tbody></table>
          : <p className="muted p-5">No batches ran in this period.</p>}
        <p className="muted px-5 pb-5 text-xs">At risk: missed their last 2 classes. Attendance in red is under the {rule.minAttendance}% needed for a certificate.</p>
      </section>
      <section className="card overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">Courses</h2>
        <table className="table mt-2"><thead><tr><th>Course</th><th>Active students</th><th>New in period</th><th>Waiting for a batch</th><th>Completed</th><th>Completion rate</th><th>Rating</th></tr></thead>
          <tbody>{byCourse.map((x) => <tr key={x.c.id}><td>{x.c.title}</td><td>{x.active}</td><td>{x.fresh}</td><td>{trainer ? "-" : x.waiting ? <a className="text-amber-700 underline" href="/admin/students">{x.waiting}</a> : 0}</td>
            <td>{x.done}</td><td>{x.all ? `${Math.round((x.done / x.all) * 100)}%` : "-"}</td><td>{x.rating ? `${x.rating}/5 (${x.reviews})` : "-"}</td></tr>)}</tbody></table>
      </section>
      <section className="card mt-6 overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">Trainer attendance</h2>
        <p className="muted px-5 text-sm">Classes up to today: started on time, started late (more than 10 minutes), held (attendance taken without pressing Start), not started and cancelled. Class rating is the average of students&apos; 1 to 5 ratings after each class.</p>
        {trainers.length ? <table className="table mt-2"><thead><tr><th>Trainer</th><th>Classes</th><th>On time</th><th>Late</th><th>Held</th><th>Not started</th><th>Cancelled</th><th>Hours taught</th><th>Class rating</th></tr></thead>
          <tbody>{trainers.map((t) => <tr key={t.id}><td className="font-semibold">{t.name}</td><td>{t.classes}</td><td>{t.onTime}</td>
            <td>{t.late ? <span className="text-amber-700">{t.late}</span> : 0}</td><td>{t.held - t.onTime - t.late}</td>
            <td>{t.missed ? <span className="font-semibold text-red-600">{t.missed}</span> : 0}</td><td>{t.cancelled}</td><td>{hours(t.minutes)}</td>
            <td>{t.rating ? <>{t.rating}/5 <span className="muted text-xs">({t.ratings})</span></> : "-"}</td></tr>)}</tbody></table>
          : <p className="muted p-5">No classes with a trainer in this period.</p>}
      </section>
    </>
  );
}
