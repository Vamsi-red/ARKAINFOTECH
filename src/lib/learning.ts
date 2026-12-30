import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { todayIST } from "./enquiry-query";
import { lastDays, points, streaks } from "./lms-core";
import { createAdminClient } from "./supabase/admin";
import { lessonsOf } from "./lessons";
import { pointsFor } from "./practice";

type DB = SupabaseClient<Database>;

// Time a student has spent on lessons: in all, each of the last 7 days, and their streak of days.
export async function learningTime(db: DB, studentId: string) {
  const { data } = await db.from("learning_days").select("day, seconds").eq("student_id", studentId).gt("seconds", 0);
  const today = todayIST(), rows = data ?? [];
  const week = lastDays(today, 7).map((day) => ({ day, seconds: rows.find((r) => r.day === day)?.seconds ?? 0 }));
  return { total: rows.reduce((a, r) => a + r.seconds, 0), week, weekTotal: week.reduce((a, d) => a + d.seconds, 0), ...streaks(rows.map((r) => r.day), today) };
}

// The lessons a student was on most recently, newest first, with their titles.
export async function recentLessons(db: DB, studentId: string, courseIds: string[], n: number) {
  if (!courseIds.length) return [];
  const { data: rows } = await db.from("lesson_progress").select("lesson, course_id, position, at").eq("student_id", studentId).in("course_id", courseIds).order("at", { ascending: false }).limit(n);
  const vids = (rows ?? []).filter((r) => !r.lesson.startsWith("s-")).map((r) => r.lesson), recs = (rows ?? []).filter((r) => r.lesson.startsWith("s-")).map((r) => r.lesson.slice(2));
  const [{ data: v }, { data: c }] = await Promise.all([
    vids.length ? db.from("course_resources").select("id, title").in("id", vids) : Promise.resolve({ data: [] as { id: string; title: string }[] }),
    recs.length ? db.from("class_sessions").select("id, title").in("id", recs) : Promise.resolve({ data: [] as { id: string; title: string | null }[] }),
  ]);
  const title = (l: string) => l.startsWith("s-") ? (c ?? []).find((x) => `s-${x.id}` === l)?.title || "Class recording" : (v ?? []).find((x) => x.id === l)?.title;
  return (rows ?? []).map((r) => ({ ...r, title: title(r.lesson) })).filter((r): r is typeof r & { title: string } => !!r.title); // a lesson since removed drops out
}

// A batch's leaderboard: points from lessons watched, classes attended, approved assignments, test scores (best attempt) and
// coding problems solved (this course's and those for every student),
// all time or since a moment (the last 7 days). Read with the service key and reduced to first name + initial and points;
// students who chose to stay off it aren't listed (they still see their own place).
export async function batchBoard(batchId: string, courseId: string, me: string, opts: { since?: string; limit?: number } = {}) {
  const db = createAdminClient(), since = opts.since ?? "";
  const [{ data: kids }, { keys }, { data: tasks }, { data: tests }, { data: held }] = await Promise.all([
    db.from("enrolments").select("student_id, profiles(full_name, hide_leaderboard)").eq("batch_id", batchId).eq("status", "active"),
    lessonsOf(db, courseId, batchId),
    db.from("assignments").select("id").eq("batch_id", batchId),
    db.from("assessments").select("id").eq("batch_id", batchId).not("published_at", "is", null),
    db.from("class_sessions").select("id, starts_at").eq("batch_id", batchId).is("cancelled_at", null).lte("starts_at", new Date().toISOString()),
  ]);
  const ids = (kids ?? []).map((k) => k.student_id);
  if (!ids.length) return null;
  const classes = (held ?? []).filter((c) => c.starts_at >= since).map((c) => c.id);
  const [{ data: seen }, { data: subs }, { data: res }, { data: came }] = await Promise.all([
    keys.length ? db.from("lessons_watched").select("student_id, lesson, at").eq("course_id", courseId).in("student_id", ids) : Promise.resolve({ data: null }),
    tasks?.length ? db.from("submissions").select("student_id, reviewed_at").eq("status", "approved").in("assignment_id", tasks.map((t) => t.id)) : Promise.resolve({ data: null }),
    tests?.length ? db.from("assessment_results").select("student_id, score, max_score, submitted_at, updated_at").in("assessment_id", tests.map((t) => t.id)).not("score", "is", null) : Promise.resolve({ data: null }),
    classes.length ? db.from("attendance").select("student_id").eq("present", true).in("session_id", classes) : Promise.resolve({ data: null }),
  ]);
  const { data: solved } = await db.from("practice_solves").select("student_id, solved_at, practice_problems(level, course_id)").in("student_id", ids).not("solved_at", "is", null);
  const code = (solved ?? []).filter((s) => !s.practice_problems?.course_id || s.practice_problems.course_id === courseId);
  const inBatch = new Set(keys), after = (at: string | null) => !since || (!!at && at >= since);
  const rows = (kids ?? []).map((k) => {
    const [first, ...rest] = (k.profiles?.full_name || "Student").trim().split(/\s+/), mine = <T extends { student_id: string }>(l: T[] | null) => (l ?? []).filter((x) => x.student_id === k.student_id);
    return {
      id: k.student_id, hidden: !!k.profiles?.hide_leaderboard, name: `${first}${rest.length ? ` ${rest.at(-1)![0]}.` : ""}`,
      points: points(mine(seen).filter((w) => inBatch.has(w.lesson) && after(w.at)).length, mine(subs).filter((x) => after(x.reviewed_at)).length,
        mine(res).filter((r) => r.max_score && after(r.submitted_at ?? r.updated_at)).map((r) => (Number(r.score) / r.max_score!) * 100), mine(came).length,
        mine(code).filter((s) => after(s.solved_at)).reduce((n, s) => n + pointsFor(s.practice_problems?.level ?? ""), 0)),
    };
  }).sort((a, b) => b.points - a.points);
  const at = rows.findIndex((r) => r.id === me);
  return { top: rows.filter((r) => !r.hidden || r.id === me).slice(0, opts.limit ?? 10).map((r) => ({ rank: rows.indexOf(r) + 1, name: r.id === me ? "You" : r.name, points: r.points, me: r.id === me })),
    rank: at + 1, points: rows[at]?.points ?? 0, of: rows.length, hidden: rows[at]?.hidden ?? false };
}

// The student's active courses with their batch, for the pages that gather work from every course (assignments, quizzes, community).
export async function myCourses(db: DB, studentId: string) {
  const { data } = await db.from("enrolments").select("batch_id, courses(id, title, slug)").eq("student_id", studentId).eq("status", "active");
  return (data ?? []).flatMap((e) => (e.courses ? [{ batch: e.batch_id, ...e.courses }] : []));
}

// Coding practice open to a student: problems for every student, and those of the courses they're actively enrolled in.
// Read with the service key (students can't read the table: hidden test answers stay on the server).
export async function practiceFor(studentId: string) {
  const db = createAdminClient(), mine = await myCourses(db, studentId);
  const ids = mine.map((c) => c.id), cols = "id, course_id, title, level, topic, sort_order";
  const { data } = await db.from("practice_problems").select(cols).or(ids.length ? `course_id.is.null,course_id.in.(${ids.join(",")})` : "course_id.is.null");
  return { problems: data ?? [], courses: mine };
}
export async function openProblem(studentId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const db = createAdminClient();
  const { data: p } = await db.from("practice_problems").select("id, course_id, title, level, topic, body, starter, tests").eq("id", id).maybeSingle();
  if (!p || !p.course_id) return p;
  const { count } = await db.from("enrolments").select("id", { count: "exact", head: true }).eq("student_id", studentId).eq("course_id", p.course_id).eq("status", "active");
  return count ? p : null;
}
