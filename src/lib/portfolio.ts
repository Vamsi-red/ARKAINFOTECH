import "server-only";
import { createAdminClient } from "./supabase/admin";

// What a portfolio shows besides what the student typed: their profile basics, certificates and approved project links.
// Read with the service key: the public page has no signed-in user, and it's only this one student's rows.
export async function portfolioExtras(studentId: string) {
  const db = createAdminClient();
  const [{ data: person }, { data: done }, { data: work }] = await Promise.all([
    db.from("profiles").select("full_name, city, qualification, specialization, college, graduation_year").eq("id", studentId).maybeSingle(),
    db.from("enrolments").select("certificate_code, completed_at, courses(title)").eq("student_id", studentId).not("certificate_code", "is", null),
    db.from("submissions").select("url, assignments(title, kind)").eq("student_id", studentId).eq("status", "approved").not("url", "is", null),
  ]);
  return {
    person,
    certificates: (done ?? []).flatMap((e) => (e.courses && e.certificate_code ? [{ course: e.courses.title, code: e.certificate_code }] : [])),
    approved: (work ?? []).flatMap((s) => (s.assignments && s.url && /^https?:\/\//.test(s.url) ? [{ title: s.assignments.title, url: s.url, project: s.assignments.kind === "project" }] : [])),
  };
}
