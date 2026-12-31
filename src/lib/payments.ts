import { markLeadsWon } from "./hot-lead";
import { creditReferral } from "./referrals";
import "server-only";
import { createAdminClient } from "./supabase/admin";
import { enrolIn } from "./enrol";
import { adminInbox, sendEmail, siteUrl } from "./email";
import { linkPaid, sendLoginDetails } from "./register";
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
  // Only the call whose update flips the status counts as first: the checkout callback and the webhook often
  // arrive together, and both reading "not paid" used to send every email (and two different login passwords) twice.
  let firstTime = false;
  if (pay.status !== "paid") {
    const { data: flipped } = await db.from("payments").update({
      status: "paid", razorpay_payment_id: paymentId, method: method ?? pay.method, credited_to: pay.renewal ? null : await creditFor(pay.student_id, pay.link_code),
      paid_at: new Date().toISOString(), error_code: null, error_description: null,
    }).eq("id", pay.id).neq("status", "paid").select("id");
    firstTime = !!flipped?.length;
  }
  // a renewal adds months to an existing enrolment, once (no new enrolment, sales credit or referral)
  if (pay.renewal) { if (firstTime) await renewed(pay.id, pay.student_id, pay.course_id); return pay.id; }
  const courses = pay.course_ids?.length ? pay.course_ids : [pay.course_id]; // /enrol can pay for several at once
  // Link payments can be part payments: enrol only once the link's whole fee is paid.
  const link = pay.link_code ? (await db.from("registration_links").select("code, fee, due_on, payment_id").eq("code", pay.link_code).maybeSingle()).data : null;
  const paid = link ? await linkPaid(link.code) : 0;
  const part = link && paid < link.fee ? { paid, fee: link.fee, balance: link.fee - paid, due: link.due_on, code: link.code } : null;
  if (link && firstTime) await syncBalance(pay.student_id, courses[0], link.code, part?.balance ?? 0, link.due_on, pay.id);
  if (!part) {
    const batch = pay.batch_id ?? (link ? await linkBatch(link.code) : null);
    await enrolIn(db, pay.student_id, courses.map((course_id) => ({ course_id, payment_id: pay.id, batch_id: course_id === pay.course_id ? batch : null })), "payment");
    for (const c of courses) await markLeadsWon(pay.student_id, c);
    if (link && !link.payment_id) await db.from("registration_links").update({ payment_id: pay.id }).eq("code", link.code); // fully paid: link closes
  }
  await creditReferral(pay.id);
  if (firstTime) await purchaseEmails(pay.id, part);
  if (firstTime) await sendLoginDetails(pay.student_id); // accounts made on /enrol: login details once
  return pay.id;
}

// The batch picked at checkout, kept on the link's first payment, for when the balance is paid later.
// ponytail: a part-paid student holds no seat until fully paid (seats_taken counts enrolments), so a batch can go one over
const linkBatch = async (code: string) =>
  (await createAdminClient().from("payments").select("batch_id").eq("link_code", code).eq("status", "paid").not("batch_id", "is", null).limit(1).maybeSingle()).data?.batch_id ?? null;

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
  const batch = await linkBatch(linkCode);
  await enrolIn(db, studentId, l.course_ids.map((course_id, i) => ({ course_id, payment_id: payId, batch_id: i ? null : batch })), "payment");
  for (const c of l.course_ids) await markLeadsWon(studentId, c);
  await db.from("registration_links").update({ payment_id: payId }).eq("code", linkCode).is("payment_id", null);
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
    `New here? Your login details come in a separate email. You can also use “Continue with Google” with ${p.profiles?.email}.`,
  ], { label: "Open my courses", url: `${siteUrl()}/portal/courses` });
  await sendEmail(adminInbox(), `New enrolment: ${p.courses?.title} (${amount})`, [
    `${p.profiles?.full_name} (${p.profiles?.email}, ${p.profiles?.phone ?? "no phone"}) paid ${amount} for ${p.courses?.title}.`,
    ...(batch ? [`Batch: ${batch}.`] : []), ...(p.coupons?.code ? [`Code used: ${p.coupons.code}.`] : []),
  ], { label: "View payments", url: `${siteUrl()}/admin/payments` });
}

async function renewed(paymentId: string, studentId: string, courseId: string) {
  const db = createAdminClient();
  const { data: e } = await db.from("enrolments").select("id").eq("student_id", studentId).eq("course_id", courseId).eq("status", "active").maybeSingle();
  const { data: until } = e ? await db.rpc("renew_access", { p_enrolment: e.id }) : { data: null };
  const { data: p } = await db.from("payments").select("amount, courses(title, slug, validity_months), profiles!payments_student_id_fkey(full_name, email, phone)").eq("id", paymentId).single();
  const day = until ? new Date(`${until}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }) : null;
  const amount = "₹" + ((p?.amount ?? 0) / 100).toLocaleString("en-IN");
  if (!until) console.error(`renewal ${paymentId}: no active enrolment to extend`);
  await sendEmail(p?.profiles?.email ?? "", `Access renewed: ${p?.courses?.title}`, [
    `Hi ${p?.profiles?.full_name || "there"},`,
    `Your payment of ${amount} (incl. GST) was successful.${day ? ` Your access to ${p?.courses?.title} now runs until ${day}.` : " Our team will update your access shortly."}`,
  ], { label: "Continue learning", url: `${siteUrl()}/portal/courses/${p?.courses?.slug ?? ""}` });
  await sendEmail(adminInbox(), `Renewal: ${p?.courses?.title} (${amount})`, [`${p?.profiles?.full_name} (${p?.profiles?.email}, ${p?.profiles?.phone ?? "no phone"}) renewed access${day ? ` until ${day}` : " (no active enrolment found: check it)"}.`],
    { label: "View payments", url: `${siteUrl()}/admin/payments` });
}
