import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { todayIST } from "./enquiry-query";
import { lastDays, streaks } from "./lms-core";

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
