import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { accessOpen } from "@/lib/lms-core";

// What a student ID card shows: name, number, open courses (and batch), photo and how long it's valid.
export async function idCard(studentId: string) {
  const db = createAdminClient(), today = todayIST();
  const [{ data: p }, { data: en }, { data: photos }] = await Promise.all([
    db.from("profiles").select("full_name, email, student_code").eq("id", studentId).maybeSingle(),
    db.from("enrolments").select("access_until, courses(title), batches(name)").eq("student_id", studentId).eq("status", "active"),
    db.from("student_documents").select("file_path").eq("student_id", studentId).eq("kind", "photo").order("created_at", { ascending: false }),
  ]);
  if (!p?.student_code) return null;
  const open = (en ?? []).filter((e) => accessOpen(e.access_until, today));
  const ends = open.map((e) => e.access_until);
  const file = (photos ?? []).find((f) => /\.(jpe?g|png|webp|gif)$/i.test(f.file_path))?.file_path;
  const photo = file ? (await db.storage.from("student-files").createSignedUrl(file, 600)).data?.signedUrl ?? null : null;
  return {
    name: p.full_name || p.email || "Student", code: p.student_code, photo,
    courses: open.map((e) => [e.courses?.title, e.batches?.name].filter(Boolean).join(" · ")),
    validUntil: !open.length ? undefined : ends.includes(null) ? null : ends.sort().at(-1)!, // undefined: not enrolled now; null: no end date
  };
}
