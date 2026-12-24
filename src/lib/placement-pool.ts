import "server-only";
import { createAdminClient } from "./supabase/admin";
import { allRows } from "./accounts";
import { standing } from "./placements";

// Every student who could be placed: anyone with an enrolment, or the Placements team marked eligible. Read with the service key
// after the caller's own check (Placements team, admin, or the student themself with `only`).
export async function studentPool(only?: string) {
  const db = createAdminClient();
  const one = <T extends { eq: (c: string, v: string) => T }>(q: T, col: string) => (only ? q.eq(col, only) : q);
  const [students, enrols, extra, apps] = await Promise.all([
    allRows((a, b) => one(db.from("profiles").select("id, full_name, email, phone, city, qualification, specialization, college, graduation_year, linkedin_url").eq("role", "student"), "id").order("id").range(a, b)),
    allRows((a, b) => one(db.from("enrolments").select("student_id, course_id, completed_at"), "student_id").order("id").range(a, b)),
    allRows((a, b) => one(db.from("placement_students").select("*"), "student_id").order("student_id").range(a, b)),
    allRows((a, b) => one(db.from("placement_applications").select("id, student_id, opening_id, status, offer_ctc, offer_date, joining_date, updated_at"), "student_id").order("id").range(a, b)),
  ]);
  return students.flatMap((s) => {
    const e = enrols.filter((x) => x.student_id === s.id), p = extra.find((x) => x.student_id === s.id), a = apps.filter((x) => x.student_id === s.id);
    if (!e.length && p?.status !== "eligible" && !a.length) return [];
    const completed = e.some((x) => x.completed_at);
    return [{ ...s, courses: [...new Set(e.map((x) => x.course_id))], done: [...new Set(e.filter((x) => x.completed_at).map((x) => x.course_id))], completed,
      skills: p?.skills ?? null, override: p?.status ?? null, note: p?.note ?? null, apps: a, standing: standing(p?.status, completed, a) }];
  });
}
export type PoolStudent = Awaited<ReturnType<typeof studentPool>>[number];
