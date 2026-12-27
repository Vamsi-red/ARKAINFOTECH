import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { todayIST } from "./enquiry-query";
import { addMonths } from "./ops";

type Row = { course_id: string; batch_id?: string | null; payment_id?: string | null };

// Enrol a student in courses, or update an enrolment they already have, without undoing what's there: no batch given keeps
// their batch, and an enrolment that's still open keeps the payment that started it and its end date. One that was removed or
// has ended comes back with a fresh access period (the course's months from today, or none). New ones get theirs from the
// database (enrolments_access). `db` is whoever writes, so the history names them. Returns an error message, or null.
export async function enrolIn(db: SupabaseClient<Database>, studentId: string, rows: Row[], source: "payment" | "manual") {
  if (!rows.length) return null;
  const ids = rows.map((r) => r.course_id), today = todayIST();
  const [{ data: have }, { data: courses }] = await Promise.all([
    db.from("enrolments").select("id, course_id, status, batch_id, payment_id, access_until").eq("student_id", studentId).in("course_id", ids),
    db.from("courses").select("id, validity_months").in("id", ids),
  ]);
  for (const r of rows) {
    const e = have?.find((x) => x.course_id === r.course_id), months = courses?.find((c) => c.id === r.course_id)?.validity_months;
    const open = e?.status === "active" && (!e.access_until || e.access_until >= today);
    const { error } = !e
      ? await db.from("enrolments").insert({ student_id: studentId, course_id: r.course_id, batch_id: r.batch_id ?? null, payment_id: r.payment_id ?? null, source, status: "active" })
      : open
        ? await db.from("enrolments").update({ batch_id: r.batch_id || e.batch_id }).eq("id", e.id)
        : await db.from("enrolments").update({ status: "active", source, batch_id: r.batch_id || e.batch_id, payment_id: r.payment_id ?? e.payment_id, access_until: months ? addMonths(today, months) : null }).eq("id", e.id);
    if (error) return error.message;
  }
  return null;
}
