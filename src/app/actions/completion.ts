"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminWrite } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { eligibleInBatch, issueCertificates } from "@/lib/certificates";

const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/.test(v);
const done = (batch: string, msg: string): never => redirect(`/admin/batches/${batch}?tab=students&ok=${encodeURIComponent(msg)}`);

// Issue certificates: one student, everyone eligible, or (override) everyone still learning.
export async function completeEnrolments(form: FormData) {
  await requireAdminWrite();
  const batch = form.get("batch_id"), mode = String(form.get("mode") ?? "");
  if (!isId(batch)) redirect("/admin/batches");
  let ids: string[];
  if (mode === "eligible") ids = await eligibleInBatch(batch);
  else if (mode === "all") {
    const { data } = await createAdminClient().from("enrolments").select("id").eq("batch_id", batch).eq("status", "active").is("completed_at", null);
    ids = (data ?? []).map((r) => r.id);
  } else ids = form.getAll("id").filter(isId);
  const n = await issueCertificates(ids, await createClient()); // writes as the signed-in admin, so change history records who
  revalidatePath(`/admin/batches/${batch}`);
  done(batch, n ? `${n} certificate${n === 1 ? "" : "s"} issued.` : "Nobody to certify yet.");
}

// Undo: the certificate link stops verifying.
export async function undoCompletion(form: FormData) {
  await requireAdminWrite();
  const id = form.get("id"), batch = form.get("batch_id");
  if (!isId(id) || !isId(batch)) redirect("/admin/batches");
  await (await createClient()).from("enrolments").update({ completed_at: null, certificate_code: null }).eq("id", id);
  revalidatePath(`/admin/batches/${batch}`);
  done(batch, "Completion undone. That certificate no longer verifies.");
}

// Completion rule used for "eligible" and automatic certificates.
export async function saveCompletionRule(form: FormData) {
  await requireAdminWrite();
  const min = Math.min(Math.max(Math.round(Number(form.get("min_attendance")) || 0), 0), 100);
  await (await createClient()).from("admin_settings").upsert({ key: "completion", value: { min_attendance: min, auto: form.get("auto") === "on" } });
  redirect(`/admin/batches?ok=${encodeURIComponent(`Completion rule saved: ${min}% attendance and every assignment approved.`)}`);
}
