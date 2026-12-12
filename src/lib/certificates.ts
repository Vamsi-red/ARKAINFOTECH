import "server-only";
import { randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { createAdminClient } from "./supabase/admin";
import { sendEmail, siteUrl } from "./email";
import { batchProgress } from "./progress";
import { signId } from "./signed";

const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I: easy to read off paper
const code = () => Array.from({ length: 10 }, () => ABC[randomInt(ABC.length)]).join("");

// Mark enrolments completed, give each a certificate code, email the student. `writer` = who does the update (for change history).
export async function issueCertificates(enrolmentIds: string[], writer?: SupabaseClient<Database>) {
  if (!enrolmentIds.length) return 0;
  const db = createAdminClient(), w = writer ?? db;
  const { data: rows } = await db.from("enrolments").select("id, profiles(full_name, email), courses(title)").in("id", enrolmentIds).eq("status", "active").is("completed_at", null);
  for (const r of rows ?? []) {
    let c = code();
    for (let i = 0; i < 3; i++) {
      const { error } = await w.from("enrolments").update({ completed_at: new Date().toISOString(), certificate_code: c }).eq("id", r.id);
      if (!error) break;
      c = code(); // unique clash, practically never
    }
    await sendEmail(r.profiles?.email ?? "", `Your certificate: ${r.courses?.title}`, [
      `Congratulations ${r.profiles?.full_name || ""}!`.trim(), `You've completed ${r.courses?.title} at Arka Infotech.`,
      "Your certificate has a QR code anyone can scan to verify it. Add the link to your LinkedIn and résumé.",
      `One favour: tell the next student how it went (2 minutes): ${siteUrl()}/review/${signId("review", r.id)}`,
    ], { label: "View certificate", url: `${siteUrl()}/certificate/${c}` });
  }
  return rows?.length ?? 0;
}

// Active, not-yet-certified students in a batch who meet the completion rule (attendance + all assignments approved).
export async function eligibleInBatch(batchId: string) {
  const db = createAdminClient();
  const { data: rows } = await db.from("enrolments").select("id, student_id").eq("batch_id", batchId).eq("status", "active").is("completed_at", null);
  if (!rows?.length) return [];
  const { progress } = await batchProgress(db, batchId, rows.map((r) => r.student_id));
  return rows.filter((r) => progress.get(r.student_id)?.eligible).map((r) => r.id);
}
