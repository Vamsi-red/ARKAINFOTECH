"use server";
import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminWrite } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { sendEmail, siteUrl } from "@/lib/email";

const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I — easy to read off paper
const code = () => Array.from({ length: 10 }, () => ABC[randomInt(ABC.length)]).join("");
const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/.test(v);

// Mark enrolments completed and issue certificates (one, or every active student in the batch).
export async function completeEnrolments(form: FormData) {
  await requireAdminWrite();
  const batch = form.get("batch_id"), ids = form.getAll("id").filter(isId);
  if (!isId(batch)) redirect("/admin/batches");
  const db = createAdminClient();
  let q = db.from("enrolments").select("id, profiles(full_name, email), courses(title)").eq("batch_id", batch).eq("status", "active").is("completed_at", null);
  if (form.get("all") !== "1") q = q.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  const { data: rows } = await q;
  const sb = await createClient(); // writes as the signed-in admin, so change history records who
  for (const r of rows ?? []) {
    let c = code();
    for (let i = 0; i < 3; i++) {
      const { error } = await sb.from("enrolments").update({ completed_at: new Date().toISOString(), certificate_code: c }).eq("id", r.id);
      if (!error) break;
      c = code(); // unique clash — practically never
    }
    await sendEmail(r.profiles?.email ?? "", `Your certificate: ${r.courses?.title}`, [
      `Congratulations ${r.profiles?.full_name || ""}!`.trim(), `You've completed ${r.courses?.title} at Arka Infotech.`,
      "Your certificate has a QR code anyone can scan to verify it — add the link to your LinkedIn and résumé.",
    ], { label: "View certificate", url: `${siteUrl()}/certificate/${c}` });
  }
  revalidatePath(`/admin/batches/${batch}`);
  redirect(`/admin/batches/${batch}?ok=${encodeURIComponent(`${rows?.length ?? 0} certificate${rows?.length === 1 ? "" : "s"} issued.`)}`);
}

// Undo: the certificate link stops verifying.
export async function undoCompletion(form: FormData) {
  await requireAdminWrite();
  const id = form.get("id"), batch = form.get("batch_id");
  if (!isId(id) || !isId(batch)) redirect("/admin/batches");
  await (await createClient()).from("enrolments").update({ completed_at: null, certificate_code: null }).eq("id", id);
  revalidatePath(`/admin/batches/${batch}`);
  redirect(`/admin/batches/${batch}?ok=${encodeURIComponent("Completion undone — that certificate no longer verifies.")}`);
}
