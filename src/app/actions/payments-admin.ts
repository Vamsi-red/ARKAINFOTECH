"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "@/lib/zod-friendly";
import { requireAdminWrite } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail, siteUrl } from "@/lib/email";
import { markLeadsWon } from "@/lib/hot-lead";
import { creditReferral } from "@/lib/referrals";
import { syncBalance } from "@/lib/payments";
import { linkPaid } from "@/lib/register";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const fail = (to: string, msg: string): never => redirect(`${to}${to.includes("?") ? "&" : "?"}error=${encodeURIComponent(msg)}`);

// Lead → student account (no password: they sign in with Google, or set one via "Forgot password").
export async function convertLead(form: FormData) {
  await requireAdminWrite();
  const id = str(form, "id"), here = `/admin/enquiries/${id}`;
  if (!isId(id)) redirect("/admin/enquiries");
  const db = createAdminClient();
  const { data: lead } = await db.from("enquiries").select("name, email, phone, channel, student_id").eq("id", id).single();
  if (!lead) redirect("/admin/enquiries");
  if (lead.student_id) redirect(`/admin/students/${lead.student_id}`);
  const email = (lead.email ?? "").toLowerCase();
  if (!z.email().safeParse(email).success) fail(here, "This lead needs a valid email first.");
  let studentId: string | null = null;
  const { data: existing } = await db.from("profiles").select("id").ilike("email", email).maybeSingle();
  if (existing) studentId = existing.id;
  else {
    const { data, error } = await db.auth.admin.createUser({ email, email_confirm: true, user_metadata: { full_name: lead.name, phone: lead.phone } });
    if (error || !data.user) fail(here, error?.message ?? "Could not create the account.");
    studentId = data.user!.id;
    await db.from("profiles").update({ signup_channel: lead.channel, phone: lead.phone }).eq("id", studentId);
    await sendEmail(email, "Welcome to Arka Infotech: your student account", [
      `Hi ${lead.name},`, "Your Arka Infotech student account is ready. Your courses, materials and receipts will all be in the student portal.",
      `Sign in with Google using ${email}, or choose “Forgot password” on the sign-in page to set a password.`,
    ], { label: "Sign in", url: `${siteUrl()}/login` });
  }
  await db.from("enquiries").update({ student_id: studentId }).eq("id", id);
  revalidatePath("/admin/enquiries");
  redirect(`/admin/students/${studentId}?ok=${encodeURIComponent(existing ? "Linked to their existing account." : "Student account created. Record their payment below.")}`);
}

const paymentSchema = z.object({
  student_id: z.uuid(),
  course_id: z.uuid({ message: "Pick a course" }),
  amount: z.coerce.number().positive("Amount must be more than 0").max(10_000_000),
  method: z.enum(["upi", "cash", "bank", "card", "other"]),
  reference: z.string().max(120),
  paid_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the payment date"),
  batch_id: z.union([z.literal(""), z.uuid()]),
  notes: z.string().max(500),
  instalment_id: z.union([z.literal(""), z.uuid()]),
  code: z.string().max(30),
});

// Manual payment (UPI/cash/bank taken outside Razorpay) → paid payment + receipt number + enrolment.
export async function recordPayment(form: FormData) {
  const { profile } = await requireAdminWrite();
  const sid = str(form, "student_id"), here = `/admin/students/${sid}`;
  const parsed = paymentSchema.safeParse(Object.fromEntries(["student_id", "course_id", "amount", "method", "reference", "paid_on", "batch_id", "notes", "instalment_id", "code"].map((k) => [k, str(form, k)])));
  if (!parsed.success) fail(here, parsed.error.issues[0].message);
  const v = parsed.data!;
  const db = createAdminClient();
  const { data: course } = await db.from("courses").select("id, title, fee").eq("id", v.course_id).single();
  if (!course) fail(here, "Course not found");
  if (v.batch_id) {
    const { data: b } = await db.from("batches").select("course_id").eq("id", v.batch_id).single();
    if (b?.course_id !== v.course_id) fail(here, "That batch belongs to a different course");
  }
  const amount = Math.round(v.amount * 100);
  const code = v.code.toUpperCase().replace(/\s+/g, "");
  const { data: coupon } = code ? await db.from("coupons").select("id, referrer_id").eq("code", code).maybeSingle() : { data: null };
  if (code && !coupon) fail(here, `No code “${code}” found.`);
  if (coupon?.referrer_id === v.student_id) fail(here, "That's the student's own referral code.");
  // paying an online link's balance in cash/UPI: count it towards that link so it shows the right balance
  const { data: inst } = v.instalment_id ? await db.from("instalments").select("note").eq("id", v.instalment_id).maybeSingle() : { data: null };
  const linkCode = inst?.note?.match(/^Balance · link ([A-Z0-9]+)$/)?.[1] ?? null;
  const { data: pay, error } = await db.from("payments").insert({
    student_id: v.student_id, course_id: v.course_id, amount, list_amount: amount, currency: "INR", link_code: linkCode,
    status: "paid", provider: "manual", method: v.method, coupon_id: coupon?.id ?? null, reference: v.reference || null, notes: v.notes || null,
    recorded_by: profile.id, paid_at: `${v.paid_on}T12:00:00+05:30`, batch_id: v.batch_id || null,
  }).select("id, receipt_no").single();
  if (error || !pay) fail(here, error?.message ?? "Could not record the payment");
  // paying an instalment: mark it paid (only an unpaid one of this student and course)
  await creditReferral(pay!.id);
  if (v.instalment_id) await db.from("instalments").update({ payment_id: pay!.id }).eq("id", v.instalment_id).eq("student_id", v.student_id).eq("course_id", v.course_id).is("payment_id", null);
  if (linkCode) { // what's left on the link becomes the new due; fully paid → enrol in all its courses
    const { data: l } = await db.from("registration_links").select("fee, due_on, course_ids").eq("code", linkCode).single();
    const left = l ? Math.max(0, l.fee - (await linkPaid(linkCode))) : 0;
    if (l) await syncBalance(v.student_id, v.course_id, linkCode, left, l.due_on, pay!.id);
    if (l && !left) {
      await db.from("enrolments").upsert(l.course_ids.map((course_id) => ({ student_id: v.student_id, course_id, payment_id: pay!.id, source: "payment", status: "active" })), { onConflict: "student_id,course_id" });
      for (const c of l.course_ids) await markLeadsWon(v.student_id, c);
      await db.from("registration_links").update({ payment_id: pay!.id }).eq("code", linkCode).is("payment_id", null);
    }
  }
  if (form.get("enrol") === "on") {
    await db.from("enrolments").upsert({ student_id: v.student_id, course_id: v.course_id, payment_id: pay!.id, batch_id: v.batch_id || null, source: "payment", status: "active" }, { onConflict: "student_id,course_id" });
    await markLeadsWon(v.student_id, v.course_id);
  }
  const { data: s } = await db.from("profiles").select("full_name, email").eq("id", v.student_id).single();
  await sendEmail(s?.email ?? "", `Payment received, receipt ARKA-${pay!.receipt_no}`, [
    `Hi ${s?.full_name || "there"},`, `We've received your payment of ₹${v.amount.toLocaleString("en-IN")} for ${course!.title}. Thank you!`,
    "Your receipt and course materials are in your student portal.",
  ], { label: "View receipt", url: `${siteUrl()}/receipt/${pay!.id}` });
  revalidatePath("/admin");
  redirect(`/admin/students/${v.student_id}?ok=${encodeURIComponent(`Payment recorded. Receipt ARKA-${pay!.receipt_no}.`)}`);
}
