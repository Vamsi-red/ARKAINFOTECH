import { markLeadsWon } from "./hot-lead";
import { creditReferral } from "./referrals";
import "server-only";
import { createAdminClient } from "./supabase/admin";
import { adminInbox, sendEmail, siteUrl } from "./email";

// Mark an order paid and enrol the student. Idempotent: the checkout callback and the
// webhook can both call this for the same order, in any order, any number of times.
export async function markOrderPaid(orderId: string, paymentId: string, method?: string | null, amountPaise?: number) {
  const db = createAdminClient();
  const { data: pay } = await db.from("payments").select("*").eq("razorpay_order_id", orderId).maybeSingle();
  if (!pay) return null;
  if (amountPaise !== undefined && amountPaise !== pay.amount) {
    console.error(`payment ${pay.id}: amount mismatch (${amountPaise} vs ${pay.amount}), not enrolling`);
    return null;
  }
  const firstTime = pay.status !== "paid";
  if (firstTime) {
    await db.from("payments").update({
      status: "paid", razorpay_payment_id: paymentId, method: method ?? pay.method,
      paid_at: new Date().toISOString(), error_code: null, error_description: null,
    }).eq("id", pay.id);
  }
  const courses = pay.course_ids?.length ? pay.course_ids : [pay.course_id]; // /enrol can pay for several at once
  await db.from("enrolments").upsert(
    courses.map((course_id) => ({ student_id: pay.student_id, course_id, payment_id: pay.id, batch_id: course_id === pay.course_id ? pay.batch_id : null, source: "payment", status: "active" })),
    { onConflict: "student_id,course_id" },
  );
  for (const c of courses) await markLeadsWon(pay.student_id, c);
  if (pay.link_code) await db.from("registration_links").update({ payment_id: pay.id }).eq("code", pay.link_code);
  await creditReferral(pay.id);
  if (firstTime) await purchaseEmails(pay.id);
  return pay.id;
}

export async function markOrderFailed(orderId: string, paymentId: string | null, code?: string | null, description?: string | null) {
  const db = createAdminClient();
  // never downgrade a paid order (a failed retry can arrive after a successful attempt)
  const { data } = await db.from("payments")
    .update({ status: "failed", razorpay_payment_id: paymentId, error_code: code ?? null, error_description: description ?? null })
    .eq("razorpay_order_id", orderId).neq("status", "paid").select("id").maybeSingle();
  return data?.id ?? null;
}

// Confirmation to the student + alert to Arka (only once per payment; no-op until email is configured).
async function purchaseEmails(paymentId: string) {
  const db = createAdminClient();
  const { data: p } = await db.from("payments").select("amount, gst_amount, course_ids, courses(title, slug), profiles!payments_student_id_fkey(full_name, email, phone), batches(name, starts_on, schedule), coupons(code)").eq("id", paymentId).single();
  if (!p) return;
  const amount = "₹" + (p.amount / 100).toLocaleString("en-IN") + (p.gst_amount ? " (incl. GST)" : "");
  if (p.course_ids && p.course_ids.length > 1) {
    const { data: cs } = await db.from("courses").select("title").in("id", p.course_ids);
    if (p.courses && cs?.length) p.courses = { ...p.courses, title: cs.map((c) => c.title).join(", ") };
  }
  const batch = p.batches ? `${p.batches.name}, starting ${p.batches.starts_on}${p.batches.schedule ? ` (${p.batches.schedule})` : ""}` : "";
  await sendEmail(p.profiles?.email ?? "", `You're enrolled: ${p.courses?.title}`, [
    `Hi ${p.profiles?.full_name || "there"},`,
    `Your payment of ${amount} was successful and you are now enrolled in ${p.courses?.title}.`,
    ...(batch ? [`Your batch: ${batch}.`] : []),
    "Your course materials are in your student portal. Our team will also reach out on WhatsApp with joining details.",
    `First time signing in? Use “Continue with Google” with ${p.profiles?.email}, or choose “Forgot password” to set a password.`,
  ], { label: "Open my courses", url: `${siteUrl()}/portal/courses` });
  await sendEmail(adminInbox(), `New enrolment: ${p.courses?.title} (${amount})`, [
    `${p.profiles?.full_name} (${p.profiles?.email}, ${p.profiles?.phone ?? "no phone"}) paid ${amount} for ${p.courses?.title}.`,
    ...(batch ? [`Batch: ${batch}.`] : []), ...(p.coupons?.code ? [`Code used: ${p.coupons.code}.`] : []),
  ], { label: "View payments", url: `${siteUrl()}/admin/payments` });
}
