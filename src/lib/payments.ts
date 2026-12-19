import { markLeadsWon } from "./hot-lead";
import { creditReferral } from "./referrals";
import "server-only";
import { createAdminClient } from "./supabase/admin";
import { adminInbox, sendEmail, siteUrl } from "./email";
import { linkPaid } from "./register";
import { creditFor } from "./sales-team";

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
      status: "paid", razorpay_payment_id: paymentId, method: method ?? pay.method, credited_to: await creditFor(pay.student_id, pay.link_code),
      paid_at: new Date().toISOString(), error_code: null, error_description: null,
    }).eq("id", pay.id);
  }
  const courses = pay.course_ids?.length ? pay.course_ids : [pay.course_id]; // /enrol can pay for several at once
  // Link payments can be part payments: enrol only once the link's whole fee is paid.
  const link = pay.link_code ? (await db.from("registration_links").select("code, fee, due_on, payment_id").eq("code", pay.link_code).maybeSingle()).data : null;
  const paid = link ? await linkPaid(link.code) : 0;
  const part = link && paid < link.fee ? { paid, fee: link.fee, balance: link.fee - paid, due: link.due_on, code: link.code } : null;
  // /enrol fee typed below the listed fee: keep the money, enrol only after someone approves it (approveFee)
  if (pay.fee_review === "needed" || pay.fee_review === "rejected") {
    if (firstTime) await feeReviewEmails(pay.id);
    await creditReferral(pay.id);
    return pay.id;
  }
  if (link && firstTime) await syncBalance(pay.student_id, courses[0], link.code, part?.balance ?? 0, link.due_on, pay.id);
  if (!part) {
    await db.from("enrolments").upsert(
      courses.map((course_id) => ({ student_id: pay.student_id, course_id, payment_id: pay.id, batch_id: course_id === pay.course_id ? pay.batch_id : null, source: "payment", status: "active" })),
      { onConflict: "student_id,course_id" },
    );
    for (const c of courses) await markLeadsWon(pay.student_id, c);
    if (link && !link.payment_id) await db.from("registration_links").update({ payment_id: pay.id }).eq("code", link.code); // fully paid: link closes
  }
  await creditReferral(pay.id);
  if (firstTime) await purchaseEmails(pay.id, part);
  return pay.id;
}

// The open "balance" due for a link (shown on Dues and in the student's portal, reminders included).
// Replaced after every part payment; when the fee is fully paid the last one is marked paid.
export async function syncBalance(studentId: string, courseId: string, code: string, balance: number, due: string | null, paymentId: string) {
  const db = createAdminClient();
  const note = `Balance · link ${code}`;
  if (!balance) { await db.from("instalments").update({ payment_id: paymentId }).eq("note", note).is("payment_id", null); return; }
  await db.from("instalments").delete().eq("note", note).is("payment_id", null);
  const later = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
  await db.from("instalments").insert({ student_id: studentId, course_id: courseId, amount: balance, due_on: due ?? later, note });
}

// A manual (cash/UPI/bank) payment may pay a due: mark it paid. If that due is an enrol link's balance,
// the rest becomes the new due, and a fully paid link enrols the student in all its courses.
export async function linkOfInstalment(instalmentId?: string | null) {
  if (!instalmentId) return null;
  const { data } = await createAdminClient().from("instalments").select("note").eq("id", instalmentId).maybeSingle();
  return data?.note?.match(/^Balance · link ([A-Z0-9]+)$/)?.[1] ?? null;
}
export async function settleManual(payId: string, studentId: string, courseId: string, instalmentId: string | null, linkCode: string | null) {
  const db = createAdminClient();
  if (instalmentId) await db.from("instalments").update({ payment_id: payId }).eq("id", instalmentId).eq("student_id", studentId).eq("course_id", courseId).is("payment_id", null);
  if (!linkCode) return;
  const { data: l } = await db.from("registration_links").select("fee, due_on, course_ids").eq("code", linkCode).single();
  if (!l) return;
  const left = Math.max(0, l.fee - (await linkPaid(linkCode)));
  await syncBalance(studentId, courseId, linkCode, left, l.due_on, payId);
  if (left) return;
  await db.from("enrolments").upsert(l.course_ids.map((course_id) => ({ student_id: studentId, course_id, payment_id: payId, source: "payment", status: "active" })), { onConflict: "student_id,course_id" });
  for (const c of l.course_ids) await markLeadsWon(studentId, c);
  await db.from("registration_links").update({ payment_id: payId }).eq("code", linkCode).is("payment_id", null);
}

// Approving a below-listed fee: enrol in every course of that payment.
export async function enrolPayment(payId: string) {
  const db = createAdminClient();
  const { data: pay } = await db.from("payments").select("id, student_id, course_id, course_ids, batch_id").eq("id", payId).single();
  if (!pay) return;
  const courses = pay.course_ids?.length ? pay.course_ids : [pay.course_id];
  await db.from("enrolments").upsert(courses.map((course_id) => ({ student_id: pay.student_id, course_id, payment_id: pay.id, batch_id: course_id === pay.course_id ? pay.batch_id : null, source: "payment", status: "active" })), { onConflict: "student_id,course_id" });
  for (const c of courses) await markLeadsWon(pay.student_id, c);
  await purchaseEmails(pay.id);
}

async function feeReviewEmails(paymentId: string) {
  const db = createAdminClient();
  const { data: p } = await db.from("payments").select("amount, list_amount, course_ids, courses(title), profiles!payments_student_id_fkey(full_name, email, phone)").eq("id", paymentId).single();
  if (!p) return;
  const rs = (n: number) => "₹" + (n / 100).toLocaleString("en-IN");
  await sendEmail(p.profiles?.email ?? "", `Payment received: ${p.courses?.title}`, [
    `Hi ${p.profiles?.full_name || "there"},`, `We've received your payment of ${rs(p.amount)} (incl. GST). Thank you!`,
    "Your counsellor will confirm the agreed fee and open your course shortly. You'll get another email as soon as it's open.",
  ], { label: "My payments", url: `${siteUrl()}/portal/payments` });
  await sendEmail(adminInbox(), `Approve fee: ${p.profiles?.full_name} paid ${rs(p.amount)} (listed ${rs(p.list_amount ?? 0)})`, [
    `${p.profiles?.full_name} (${p.profiles?.phone ?? "no phone"}) entered a fee below the listed price for ${p.courses?.title} and paid ${rs(p.amount)} incl. GST.`,
    "Approve it to open their course, or reject it and refund in Razorpay.",
  ], { label: "Review", url: `${siteUrl()}/admin/sales#fees` });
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
type Part = { paid: number; fee: number; balance: number; due: string | null; code: string } | null;
async function purchaseEmails(paymentId: string, part: Part = null) {
  const db = createAdminClient();
  const { data: p } = await db.from("payments").select("amount, gst_amount, course_ids, courses(title, slug), profiles!payments_student_id_fkey(full_name, email, phone), batches(name, starts_on, schedule), coupons(code)").eq("id", paymentId).single();
  if (!p) return;
  const amount = "₹" + (p.amount / 100).toLocaleString("en-IN") + (p.gst_amount ? " (incl. GST)" : "");
  if (p.course_ids && p.course_ids.length > 1) {
    const { data: cs } = await db.from("courses").select("title").in("id", p.course_ids);
    if (p.courses && cs?.length) p.courses = { ...p.courses, title: cs.map((c) => c.title).join(", ") };
  }
  const rs = (n: number) => "₹" + (n / 100).toLocaleString("en-IN");
  if (part) {
    const due = part.due ? ` by ${new Date(part.due + "T12:00:00+05:30").toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" })}` : "";
    await sendEmail(p.profiles?.email ?? "", `Payment received: ${p.courses?.title}`, [
      `Hi ${p.profiles?.full_name || "there"},`,
      `We've received your payment of ${amount} for ${p.courses?.title}. Thank you!`,
      `Paid so far: ${rs(part.paid)} of ${rs(part.fee)} (before GST). Balance: ${rs(part.balance)}${due}.`,
      "Your course access opens as soon as the full fee is paid. Pay the balance any time, in one go or in parts, from the same link.",
    ], { label: "Pay the balance", url: `${siteUrl()}/enrol/${part.code}` });
    await sendEmail(adminInbox(), `Part payment: ${p.courses?.title} (${amount})`, [
      `${p.profiles?.full_name} (${p.profiles?.email}, ${p.profiles?.phone ?? "no phone"}) paid ${amount}. Paid ${rs(part.paid)} of ${rs(part.fee)}; balance ${rs(part.balance)}${due}.`,
    ], { label: "View dues", url: `${siteUrl()}/admin/dues` });
    return;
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
