"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { readSigned } from "@/lib/signed";
import { adminInbox, sendEmail, siteUrl } from "@/lib/email";
import { requireBatchWrite } from "@/lib/auth";
import { signId } from "@/lib/signed";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

// Public review form (signed link per enrolment). Lands unpublished + verified; admin approves.
export async function submitReview(form: FormData) {
  const token = str(form, "token"), id = readSigned("review", token);
  const back = (q: string): never => redirect(`/review/${encodeURIComponent(token)}?${q}`);
  if (!id) redirect("/");
  const rating = Number(str(form, "rating")), quote = str(form, "quote").slice(0, 1000), name = str(form, "name").slice(0, 120);
  if (!(rating >= 1 && rating <= 5)) back(`error=${encodeURIComponent("Pick a star rating.")}`);
  if (quote.length < 20) back(`error=${encodeURIComponent("Please write at least a sentence about your experience.")}`);
  if (!name) back(`error=${encodeURIComponent("Add the name to show with your review.")}`);
  const db = createAdminClient();
  const { data: e } = await db.from("enrolments").select("student_id, course_id, batches(name, starts_on), courses(title)").eq("id", id!).eq("status", "active").maybeSingle();
  if (!e) redirect("/");
  const batch = e.batches ? `Batch ${new Date(e.batches.starts_on + "T00:00:00+05:30").toLocaleDateString("en-IN", { month: "short", year: "numeric" })}` : null;
  const row = { name, role: str(form, "role").slice(0, 120) || `${e.courses?.title} student`, quote, course_id: e.course_id, student_id: e.student_id,
    rating, verified: true, batch_label: batch, consent: form.get("consent") === "on", source: "request" as const, published: false };
  const { data: old } = await db.from("testimonials").select("id").eq("student_id", e.student_id).eq("course_id", e.course_id).maybeSingle();
  const { error } = old ? await db.from("testimonials").update(row).eq("id", old.id) : await db.from("testimonials").insert(row);
  if (error) back(`error=${encodeURIComponent("Something went wrong. Please try again.")}`);
  await sendEmail(adminInbox(), `New ${rating}/5 review from ${name}`, [`“${quote}”`, row.consent ? "They agreed to it being shown on the website." : "They did NOT agree to it being shown publicly."], { label: "Review and publish", url: `${siteUrl()}/admin/testimonials` });
  revalidatePath("/admin/testimonials");
  back(`done=${rating}`);
}

// Batch page: email a review link to every active student in the batch who hasn't reviewed yet.
export async function requestReviews(form: FormData) {
  const batch = str(form, "batch_id");
  const { base } = await requireBatchWrite(batch);
  const db = createAdminClient();
  const { data: rows } = await db.from("enrolments").select("id, student_id, course_id, profiles(full_name, email), courses(title)").eq("batch_id", batch).eq("status", "active");
  const { data: done } = await db.from("testimonials").select("student_id, course_id").in("student_id", (rows ?? []).map((r) => r.student_id));
  let n = 0;
  for (const r of rows ?? []) {
    if ((done ?? []).some((d) => d.student_id === r.student_id && d.course_id === r.course_id) || !r.profiles?.email) continue;
    await sendEmail(r.profiles.email, `How was ${r.courses?.title}?`, [`Hi ${r.profiles.full_name || "there"},`,
      `You've been learning ${r.courses?.title} with Arka Infotech. Would you take 2 minutes to tell the next student how it went?`],
      { label: "Write a quick review", url: `${siteUrl()}/review/${signId("review", r.id)}` });
    n++;
  }
  redirect(`${base}/batches/${batch}?tab=students&ok=${encodeURIComponent(n ? `Review request emailed to ${n} student${n === 1 ? "" : "s"}.` : "Everyone has already reviewed (or has no email).")}`);
}
