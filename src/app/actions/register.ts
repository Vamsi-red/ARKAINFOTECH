"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "@/lib/zod-friendly";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireLeadsWrite, requireOps } from "@/lib/auth";
import { createOrder, paymentsOpenFor, publicKeyId, verifyPaymentSignature } from "@/lib/razorpay";
import { markOrderPaid, syncBalance } from "@/lib/payments";
import { mergeRepeat } from "@/lib/hot-lead";
import { pickOwner } from "@/lib/assign";
import { getAttribution } from "@/lib/attribution";
import { HUMAN_ERROR, isHuman } from "@/lib/turnstile";
import { getRules } from "@/lib/sales-team";
import { adminInbox, sendEmail, siteUrl } from "@/lib/email";
import { feeLinks, linkPaid, newLinkCode, openLink, studentFor, ticketFor, ticketOk } from "@/lib/register";
import { MIN_ENROL, gstOn } from "@/lib/gst";
import { STAGE_LABEL } from "@/lib/stages";

const details = z.object({
  name: z.string().trim().min(2, "Please enter your full name").max(120),
  email: z.email("Please enter a valid email").max(200).transform((e) => e.toLowerCase()),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, "Please enter a valid 10-digit mobile number"),
});
type Details = z.infer<typeof details>;
const read = (f: FormData) => details.safeParse({ name: f.get("name"), email: String(f.get("email") ?? "").trim(), phone: String(f.get("phone") ?? "").replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "") });

export type DetailsResult = { ok: true; ticket: string; values: Details } | { ok: false; error: string; values: Details };

// Step 1: details → lead for the counsellors (merged by phone) + a ticket for step 2.
export async function registerDetails(_prev: DetailsResult | null, form: FormData): Promise<DetailsResult> {
  const p = read(form);
  const values = { name: String(form.get("name") ?? "").slice(0, 120), email: String(form.get("email") ?? "").slice(0, 200), phone: String(form.get("phone") ?? "").slice(0, 20) }; // refill the form on errors
  if (!p.success) return { ok: false, error: p.error.issues[0].message, values };
  if (!(await isHuman(form))) return { ok: false, error: HUMAN_ERROR, values };
  const v = p.data, phone = `+91 ${v.phone}`, link = String(form.get("link") ?? "");
  const lead = link ? await openLink(link) : null;
  if (!lead?.enquiry_id && !(await mergeRepeat(phone, null, "registration form"))) {
    await createAdminClient().from("enquiries").insert({
      name: v.name, phone, email: v.email, source: "register", hot: true, message: "Started the registration form",
      ...(await getAttribution()), owner_id: await pickOwner(null),
    });
  }
  return { ok: true, ticket: ticketFor(v.email), values: v };
}

export type PayResult =
  | { ok: true; orderId: string; amount: number; keyId: string; description: string; name: string; email: string; phone: string }
  | { ok: false; error: string };

// Step 2: price is worked out here only (link fee, or course fees + coupon), never taken from the browser.
export async function registerPay(input: { ticket: string; name: string; email: string; phone: string; courseIds: string[]; link: string; code?: string; amount?: number; fee?: number }): Promise<PayResult> {
  const f = new FormData();
  for (const k of ["name", "email", "phone"] as const) f.set(k, input[k]);
  const p = read(f);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const v = p.data, phone = `+91 ${v.phone}`;
  if (!ticketOk(String(input.ticket ?? ""), v.email)) return { ok: false, error: "Your session expired. Please go back to step 1 and continue again." };
  if (!paymentsOpenFor()) return { ok: false, error: "Online payments are not switched on yet. Please contact us on WhatsApp." };

  const db = createAdminClient();
  const link = input.link ? await openLink(input.link) : null;
  if (input.link && !link) return { ok: false, error: "This registration link has expired or was already used. Ask your counsellor for a new one." };
  if (link?.approval === "needed" || link?.approval === "rejected") return { ok: false, error: "This link is waiting for approval. Your counsellor will let you know." };
  const ids = link ? link.course_ids : [...new Set((input.courseIds ?? []).filter((x) => /^[0-9a-f-]{36}$/.test(x)))].slice(0, 10);
  if (!ids.length) return { ok: false, error: "Please select at least one course." };
  const { data: courses } = await db.from("courses").select("id, title, fee, published").in("id", ids);
  const picked = ids.map((id) => courses?.find((c) => c.id === id)).filter((c) => c && (link || (c.published && c.fee > 0))) as { id: string; title: string; fee: number }[];
  if (picked.length !== ids.length) return { ok: false, error: "One of the selected courses is not available. Please refresh and choose again." };

  const studentId = await studentFor(v.name, v.email, phone);
  if (!studentId) return { ok: false, error: "Could not set up your student account. Please try again or contact us." };
  const { data: had } = await db.from("enrolments").select("course_id").eq("student_id", studentId).eq("status", "active").in("course_id", ids);
  if (had?.length) return { ok: false, error: `You are already enrolled in ${picked.filter((c) => had.some((h) => h.course_id === c.id)).map((c) => c.title).join(", ")}. Untick it to continue.` };

  let base = 0, list = 0, partCode: string | null = null;
  if (link) {
    // part payments: any amount from the link's minimum up to what's left (rupees in, paise here)
    const amt = Math.round(Number(input.amount ?? link.balance / 100) * 100);
    if (!(amt >= link.min)) return { ok: false, error: `Please pay at least ₹${(link.min / 100).toLocaleString("en-IN")}.` };
    if (amt > link.balance) return { ok: false, error: `The balance is ₹${(link.balance / 100).toLocaleString("en-IN")}. Please enter that or less.` };
    base = list = amt;
  }
  else {
    // the fee agreed in counselling, typed by the student (before GST)
    list = picked.reduce((a, c) => a + c.fee * 100, 0);
    base = Math.round(Number(input.fee ?? list / 100) * 100);
    if (!(base >= Math.min(MIN_ENROL, list))) return { ok: false, error: `Please pay at least ₹${(Math.min(MIN_ENROL, list) / 100).toLocaleString("en-IN")} to enrol.` };
    if (base > 10_000_000_00) return { ok: false, error: "That amount looks too large. Please check the fee." };
    // less than the full fee = a part payment: it opens a balance (same as a counsellor's link) and the
    // course stays locked until the rest is paid, or staff accept the amount as the full fee
    if (base < list) {
      partCode = newLinkCode();
      const { data: lead } = await db.from("enquiries").select("id").eq("phone", phone).order("created_at", { ascending: false }).limit(1).maybeSingle();
      const { error: le } = await db.from("registration_links").insert({
        code: partCode, enquiry_id: lead?.id ?? null, name: v.name, email: v.email, phone, course_ids: ids, fee: list,
        expires_at: new Date(Date.now() + 2 * 86400_000).toISOString(), // only matters until the first payment
      });
      if (le) { console.error("part link", le); return { ok: false, error: "Could not start the payment. Please try again." }; }
    }
  }
  const gst = gstOn(base), amount = base + gst;
  const { data: pay, error } = await db.from("payments").insert({
    student_id: studentId, course_id: ids[0], course_ids: ids, amount, list_amount: amount, // no discount here: a part payment leaves a balance, it isn't money off (reports: discount = list_amount - amount)
    gst_amount: gst, link_code: link?.code ?? partCode, currency: "INR", status: "created",
  }).select("id").single();
  if (error || !pay) { console.error("register payment", error); return { ok: false, error: "Could not start the payment. Please try again." }; }
  const description = picked.map((c) => c.title).join(", ").slice(0, 250);
  try {
    const order = await createOrder(amount, pay.id, { payment_id: pay.id, student_id: studentId, courses: description, link: link?.code ?? partCode ?? "" });
    await db.from("payments").update({ razorpay_order_id: order.id }).eq("id", pay.id);
    return { ok: true, orderId: order.id, amount, keyId: publicKeyId(), description, name: v.name, email: v.email, phone: v.phone };
  } catch (e) {
    console.error("razorpay order", e);
    await db.from("payments").update({ status: "failed", error_description: "Could not create Razorpay order" }).eq("id", pay.id);
    return { ok: false, error: "Payment gateway is not responding. Please try again in a minute." };
  }
}

export type Receipt = { receiptNo: number; paidAt: string; name: string; email: string; phone: string; courses: string[]; base: number; gst: number; total: number; discount: number; ref: string;
  part: { paid: number; fee: number; balance: number; due: string | null; code: string } | null }; // part = not fully paid yet: course locked

// Step 3: Razorpay's signature proves this browser made the payment, so it may see the receipt without signing in.
export async function registerConfirm(orderId: string, paymentId: string, signature: string): Promise<{ ok: true; receipt: Receipt } | { ok: false; error: string }> {
  if (!verifyPaymentSignature(String(orderId), String(paymentId), String(signature))) return { ok: false, error: "We could not confirm this payment. If money was taken, it will show in your portal within a few minutes." };
  await markOrderPaid(orderId, paymentId);
  const db = createAdminClient();
  const { data: p } = await db.from("payments").select("*, profiles!payments_student_id_fkey(full_name, email, phone)").eq("razorpay_order_id", orderId).maybeSingle();
  if (!p || p.status !== "paid") return { ok: false, error: "Payment received; your receipt will appear in your portal shortly." };
  const ids = p.course_ids?.length ? p.course_ids : [p.course_id];
  const { data: cs } = await db.from("courses").select("id, title").in("id", ids);
  const base = p.amount - p.gst_amount;
  const link = p.link_code ? (await db.from("registration_links").select("code, fee, due_on").eq("code", p.link_code).maybeSingle()).data : null;
  const paid = link ? await linkPaid(link.code) : 0;
  const part = link && paid < link.fee ? { paid, fee: link.fee, balance: link.fee - paid, due: link.due_on, code: link.code } : null;
  return { ok: true, receipt: { part,
    receiptNo: p.receipt_no ?? 0, paidAt: p.paid_at ?? p.created_at, name: p.profiles?.full_name ?? "", email: p.profiles?.email ?? "", phone: p.profiles?.phone ?? "",
    courses: ids.map((id) => cs?.find((c) => c.id === id)?.title ?? "Course"), base, gst: p.gst_amount, total: p.amount,
    discount: p.list_amount && p.list_amount > p.amount ? p.list_amount - p.amount : 0, ref: p.razorpay_payment_id ?? "",
  } };
}

/* ---------- counsellor / admin: links with a locked fee ---------- */

const linkSchema = z.object({
  enquiry_id: z.uuid(),
  course_ids: z.array(z.uuid()).min(1, "Pick at least one course").max(10),
  fee: z.coerce.number().min(1, "Enter the agreed fee").max(10_000_000),
  days: z.coerce.number().int().min(1).max(30).catch(7),
  min: z.union([z.literal(""), z.coerce.number().min(1, "Minimum payment must be at least ₹1")]),
  due_on: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a valid due date")]),
});

export async function createRegLink(form: FormData) {
  const { profile, base, isLead } = await requireLeadsWrite();
  const id = String(form.get("enquiry_id") ?? ""), here = `${base}/enquiries/${id}`;
  const p = linkSchema.safeParse({ enquiry_id: id, course_ids: form.getAll("course_ids").map(String), fee: form.get("fee"), days: form.get("days"), min: String(form.get("min") ?? "").trim(), due_on: String(form.get("due_on") ?? "") });
  if (!p.success) redirect(`${here}?error=${encodeURIComponent(p.error.issues[0].message)}`);
  const v = p.data;
  if (v.min !== "" && v.min > v.fee) redirect(`${here}?error=${encodeURIComponent("The minimum payment can't be more than the total fee.")}`);
  const sb = await createClient();
  const { data: lead } = await sb.from("enquiries").select("id, name, email, phone, status, notes").eq("id", v.enquiry_id).maybeSingle(); // RLS: counsellors see only their leads
  if (!lead) redirect(`${base}/enquiries`);
  const db = createAdminClient();
  const { data: cs } = await db.from("courses").select("fee").in("id", v.course_ids);
  if (cs?.length !== v.course_ids.length) redirect(`${here}?error=${encodeURIComponent("A selected course no longer exists.")}`);
  // a fee more than the allowed % below the listed fees waits for a team lead / admin
  const list = (cs ?? []).reduce((a, c) => a + c.fee * 100, 0), fee = Math.round(v.fee * 100), { discount_pct } = await getRules();
  const needsOk = !isLead && discount_pct > 0 && list > 0 && fee < list * (1 - discount_pct / 100);
  const code = newLinkCode();
  const { error } = await db.from("registration_links").insert({
    code, enquiry_id: lead.id, name: lead.name, email: lead.email, phone: lead.phone, course_ids: v.course_ids,
    fee, approval: needsOk ? "needed" : null, min_amount: v.min === "" ? null : Math.round(v.min * 100), due_on: v.due_on || null, created_by: profile.id, expires_at: new Date(Date.now() + v.days * 86400_000).toISOString(),
  });
  if (error) redirect(`${here}?error=${encodeURIComponent("Could not create the link. Please try again.")}`);
  // the agreed fee is what we now expect; a lead not yet that far moves to Payment pending
  const moves = ["new", "contacted", "interested", "counselling", "follow_up"].includes(lead.status);
  const log = moves ? `[${new Date().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })} · ${profile.full_name || "Sales"}] Registration link sent · Moved ${STAGE_LABEL[lead.status]} → Payment pending` : "";
  await sb.from("enquiries").update({ expected_amount: fee, ...(log ? { status: "payment_pending" as const, notes: [log, lead.notes].filter(Boolean).join("\n").slice(0, 20000) } : {}) }).eq("id", lead.id);
  revalidatePath(here);
  if (needsOk) await sendEmail(adminInbox(), `Discount approval needed: ${lead.name}`, [
    `${profile.full_name || "A salesperson"} created an enrol link at ₹${v.fee.toLocaleString("en-IN")} (listed ₹${(list / 100).toLocaleString("en-IN")}), more than ${discount_pct}% off.`,
  ], { label: "Review", url: `${siteUrl()}/admin/sales#approvals` });
  redirect(`${here}?ok=${encodeURIComponent(needsOk ? `This fee is more than ${discount_pct}% below the listed fee, so a team lead or admin must approve it before the link accepts payment.` : "Registration link ready. Send it on WhatsApp below.")}#reg-links`);
}

export async function cancelRegLink(form: FormData) {
  const { base } = await requireLeadsWrite();
  const code = String(form.get("code") ?? ""), id = String(form.get("enquiry_id") ?? "");
  const { data: lead } = await (await createClient()).from("enquiries").select("id").eq("id", id).maybeSingle();
  if (lead) await createAdminClient().from("registration_links").update({ cancelled: true }).eq("code", code).eq("enquiry_id", lead.id).is("payment_id", null);
  revalidatePath(`${base}/enquiries/${id}`);
  redirect(`${base}/enquiries/${id}?ok=${encodeURIComponent("Link cancelled.")}#reg-links`);
}

/* ---------- Operations: agreed fee for students who enrolled before agreed fees existed ---------- */

// Set (Operations, once) or change (admin) the agreed fee of a course a student already has. It becomes an enrol link in their
// name: their earlier payments for the course count towards it, and the rest replaces the course's unpaid instalments as one
// balance they can pay online. They keep the course meanwhile. Like sales links, more than the set % below the listed fee is
// for an admin only. approved_by = the admin who last changed it (the page shows who set and who changed it).
export async function setAgreedFee(form: FormData) {
  const { profile, isAdmin } = await requireOps();
  const sid = String(form.get("student_id") ?? ""), cid = String(form.get("course_id") ?? ""), back = "/operations/fees";
  const fee = Math.round(Number(form.get("fee")) * 100), due = String(form.get("due_on") ?? "");
  const no = (m: string): never => redirect(`${back}?error=${encodeURIComponent(m)}#s-${sid}`);
  if (!z.uuid().safeParse(sid).success || !z.uuid().safeParse(cid).success) redirect(back);
  if (!(fee >= 100 && fee <= 10_000_000_00)) no("Enter the agreed fee in rupees.");
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) no("Pick a valid due date.");
  const db = createAdminClient();
  const [{ data: enr }, { data: course }, { data: s }] = await Promise.all([
    db.from("enrolments").select("id").eq("student_id", sid).eq("course_id", cid).eq("status", "active").maybeSingle(),
    db.from("courses").select("fee").eq("id", cid).maybeSingle(),
    db.from("profiles").select("full_name, email, phone").eq("id", sid).maybeSingle(),
  ]);
  if (!enr || !course || !s) no("This student doesn't have this course.");
  const had = (await feeLinks(sid)).find((l) => l.courseIds.length === 1 && l.courseIds[0] === cid);
  if (had && !isAdmin) no("The agreed fee is already set. Only an admin can change it.");
  const { discount_pct } = await getRules(), list = course!.fee * 100;
  if (!isAdmin && discount_pct > 0 && list > 0 && fee < list * (1 - discount_pct / 100)) no(`That's more than ${discount_pct}% below the listed fee. Ask an admin to set it.`);
  let code = had?.code ?? "";
  if (had) await db.from("registration_links").update({ fee, approved_by: profile.id, approval: "approved", due_on: due || null }).eq("code", code);
  else {
    code = newLinkCode();
    const { data: lead } = await db.from("enquiries").select("id").eq("student_id", sid).order("created_at", { ascending: false }).limit(1).maybeSingle();
    const { error } = await db.from("registration_links").insert({ code, enquiry_id: lead?.id ?? null, name: s!.full_name, email: s!.email, phone: s!.phone, course_ids: [cid], fee,
      due_on: due || null, created_by: profile.id, expires_at: new Date(Date.now() + 2 * 365 * 86400_000).toISOString() });
    if (error) no("Could not save the fee. Please try again.");
    // payments they already made for this course count towards it (ponytail: a payment for several courses at once is left out)
    const { data: old } = await db.from("payments").select("id, course_ids").eq("student_id", sid).eq("course_id", cid).eq("status", "paid").eq("renewal", false).is("link_code", null);
    const ids = (old ?? []).filter((p) => (p.course_ids?.length ?? 1) <= 1).map((p) => p.id);
    if (ids.length) await db.from("payments").update({ link_code: code }).in("id", ids);
  }
  const paid = await linkPaid(code), left = Math.max(0, fee - paid);
  const { data: last } = await db.from("payments").select("id").eq("link_code", code).eq("status", "paid").order("paid_at", { ascending: false }).limit(1).maybeSingle();
  await db.from("instalments").delete().eq("student_id", sid).eq("course_id", cid).is("payment_id", null); // one balance instead of the old plan
  await db.from("registration_links").update({ payment_id: left ? null : last?.id ?? null }).eq("code", code);
  if (left) await syncBalance(sid, cid, code, left, due || null, last?.id ?? "");
  revalidatePath(back);
  redirect(`${back}?ok=${encodeURIComponent(`Agreed fee ₹${(fee / 100).toLocaleString("en-IN")} saved for ${s!.full_name || s!.email}: paid ₹${(paid / 100).toLocaleString("en-IN")}, ${left ? `balance ₹${(left / 100).toLocaleString("en-IN")} (they see it in their portal and can pay online)` : "fully paid"}.`)}#s-${sid}`);
}

