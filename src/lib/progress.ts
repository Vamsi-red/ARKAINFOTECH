import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { createAdminClient } from "./supabase/admin";
import { progressOf, type Progress } from "./progress-core";
import { lessonsOf } from "./lessons";

type DB = SupabaseClient<Database>;
export type { Progress };

export async function completionRule() {
  const { data } = await createAdminClient().from("admin_settings").select("value").eq("key", "completion").maybeSingle();
  const v = (data?.value ?? {}) as { min_attendance?: number; auto?: boolean };
  return { minAttendance: typeof v.min_attendance === "number" ? v.min_attendance : 75, auto: v.auto !== false };
}

// Progress for every student in a batch, through whatever client the caller has (RLS decides what it may read).
export async function batchProgress(db: DB, batchId: string, studentIds: string[], minAttendance?: number) {
  const now = new Date().toISOString();
  const admin = createAdminClient();
  const [{ data: sessions }, { data: tasks }, rule, { data: batch }] = await Promise.all([
    db.from("class_sessions").select("id, starts_at").eq("batch_id", batchId).is("cancelled_at", null).order("starts_at"),
    db.from("assignments").select("id").eq("batch_id", batchId),
    minAttendance === undefined ? completionRule() : Promise.resolve({ minAttendance }),
    admin.from("batches").select("course_id").eq("id", batchId).maybeSingle(),
  ]);
  // the lesson list is course content (the admin client, as trainers can't read course-wide videos); who watched what goes through the caller's client
  const keys = batch ? (await lessonsOf(admin, batch.course_id, batchId)).keys : [];
  const { data: seen } = keys.length && studentIds.length ? await db.from("lessons_watched").select("student_id, lesson").eq("course_id", batch!.course_id).in("student_id", studentIds) : { data: [] };
  const held = (sessions ?? []).filter((s) => s.starts_at <= now).map((s) => s.id);
  const [{ data: att }, { data: subs }] = await Promise.all([
    held.length && studentIds.length ? db.from("attendance").select("session_id, student_id, present").in("session_id", held).in("student_id", studentIds) : Promise.resolve({ data: [] }),
    tasks?.length && studentIds.length ? db.from("submissions").select("assignment_id, student_id, status").in("assignment_id", tasks.map((t) => t.id)).in("student_id", studentIds) : Promise.resolve({ data: [] }),
  ]);
  const out = new Map<string, Progress>();
  for (const sid of studentIds) {
    const mine = (att ?? []).filter((a) => a.student_id === sid);
    out.set(sid, progressOf({
      held, marked: new Set(mine.map((a) => a.session_id)), present: new Set(mine.filter((a) => a.present).map((a) => a.session_id)),
      assignments: (tasks ?? []).map((t) => t.id),
      subs: new Map((subs ?? []).filter((s) => s.student_id === sid).map((s) => [s.assignment_id, s.status])),
      minAttendance: rule.minAttendance,
      lessons: { watched: keys.filter((k) => (seen ?? []).some((w) => w.student_id === sid && w.lesson === k)).length, total: keys.length },
    }));
  }
  return { progress: out, minAttendance: rule.minAttendance, held: held.length };
}

// Published tests in a batch and each student's results: how many have a score, the average %, how many passed.
// Kept apart from completion %, so certificate rules don't change.
export type TestSummary = { total: number; taken: number; avg: number | null; passed: number };
export async function batchTests(db: DB, batchId: string, studentIds: string[]) {
  const { data: tests } = await db.from("assessments").select("id, pass_percent").eq("batch_id", batchId).not("published_at", "is", null);
  const { data: res } = tests?.length && studentIds.length
    ? await db.from("assessment_results").select("assessment_id, student_id, score, max_score").in("assessment_id", tests.map((t) => t.id)).in("student_id", studentIds).not("score", "is", null)
    : { data: [] };
  const pass = new Map((tests ?? []).map((t) => [t.id, t.pass_percent]));
  const out = new Map<string, TestSummary>();
  for (const sid of studentIds) {
    const pct = (res ?? []).filter((r) => r.student_id === sid && r.max_score).map((r) => ({ p: (Number(r.score) / r.max_score!) * 100, need: pass.get(r.assessment_id) ?? 0 }));
    out.set(sid, { total: tests?.length ?? 0, taken: pct.length, avg: pct.length ? Math.round(pct.reduce((a, x) => a + x.p, 0) / pct.length) : null, passed: pct.filter((x) => x.p >= x.need).length });
  }
  return out;
}
