"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminWrite } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { splitPlan } from "@/lib/instalments";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const go = (sid: string, msg: string, kind = "ok"): never => redirect(`/admin/students/${sid}?${kind}=${encodeURIComponent(msg)}#instalments`);

// Student page: split an amount into 1 to 12 monthly instalments.
export async function addPlan(form: FormData) {
  const { profile } = await requireAdminWrite();
  const sid = str(form, "student_id"), course = str(form, "course_id");
  if (!isId(sid)) redirect("/admin/students");
  const total = Math.round(Number(str(form, "total")) * 100), parts = Number(str(form, "parts")), first = str(form, "first_due");
  if (!isId(course)) go(sid, "Pick a course.", "error");
  if (!(total >= 100) || total > 1e9) go(sid, "Enter the amount still to be paid.", "error");
  if (!(parts >= 1 && parts <= 12)) go(sid, "Instalments must be between 1 and 12.", "error");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(first)) go(sid, "Pick the first due date.", "error");
  const note = str(form, "note").slice(0, 200) || null;
  const rows = splitPlan(total, parts, first).map((r) => ({ ...r, student_id: sid, course_id: course, note, created_by: profile.id }));
  const { error } = await (await createClient()).from("instalments").insert(rows);
  if (error) go(sid, error.message, "error");
  revalidatePath("/admin", "layout");
  go(sid, `${rows.length} instalment${rows.length === 1 ? "" : "s"} added.`);
}

export async function deleteInstalment(form: FormData) {
  await requireAdminWrite();
  const id = str(form, "id"), sid = str(form, "student_id");
  if (!isId(id) || !isId(sid)) redirect("/admin/students");
  await (await createClient()).from("instalments").delete().eq("id", id).is("payment_id", null); // paid ones stay as a record
  revalidatePath("/admin", "layout");
  go(sid, "Instalment removed.");
}
