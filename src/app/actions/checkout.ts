"use server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createOrder, paymentsOpenFor, publicKeyId } from "@/lib/razorpay";
import { quote, upcomingBatches } from "@/lib/sales";
import { MIN_ENROL, gstOn } from "@/lib/gst";
import { newLinkCode } from "@/lib/register";

export type CheckoutResult =
  | { ok: true; orderId: string; paymentId: string; amount: number; keyId: string; course: string; name: string; email: string; phone: string }
  | { ok: false; error: string; enrolledSlug?: string };

export type PriceResult = { ok: true; final: number; list: number; discount: number; label: string } | { ok: false; error: string };

// "Apply" button on checkout: shows the discounted price. Checkout recomputes it anyway.
export async function previewCode(slug: string, code: string): Promise<PriceResult> {
  const sb = await createClient();
  const { data: course } = await sb.from("courses").select("id, fee, published").eq("slug", slug).maybeSingle();
  if (!course?.published) return { ok: false, error: "This course is not available." };
  const { data: { user } } = await sb.auth.getUser();
  const q = await quote(course, code, user?.id);
  if (!q.ok) return q;
  const c = q.coupon;
  return { ok: true, final: q.finalPaise / 100, list: q.listPaise / 100, discount: q.discountPaise / 100,
    label: c ? (c.kind === "percent" ? `${c.value}% off` : `₹${c.value.toLocaleString("en-IN")} off`) + (c.description ? ` · ${c.description}` : "") : "" };
}

// Creates our payment record + a Razorpay order. Price, coupon, seats and the amount are all checked here, never trusted from the browser.
// `pay` = rupees to pay now before GST: ₹1,000 up to the full price (blank = all of it). Less than the full price is a part
// payment: like /enrol it opens a balance link, and the course unlocks once that's paid (lib/payments markOrderPaid).
export async function startCheckout(slug: string, batchId: string | null, code: string | null, pay?: number): Promise<CheckoutResult> {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { ok: false, error: "Please sign in again." };
  if (!paymentsOpenFor()) return { ok: false, error: "Online payments are not switched on yet. Please enrol via WhatsApp for now." };

  const [{ data: course }, { data: profile }] = await Promise.all([
    sb.from("courses").select("id, title, slug, fee, published").eq("slug", slug).maybeSingle(),
    sb.from("profiles").select("full_name, email, phone").eq("id", user.id).single(),
  ]);
  if (!course || !course.published) return { ok: false, error: "This course is not available." };
  if (course.fee <= 0) return { ok: false, error: "This course has no price set. Please contact us." };
  const { data: existing } = await sb.from("enrolments").select("id").eq("course_id", course.id).eq("student_id", user.id).eq("status", "active").maybeSingle();
  if (existing) return { ok: false, error: "You are already enrolled in this course.", enrolledSlug: course.slug };

  // ponytail: seats are checked when checkout starts; two buyers racing for the last seat can both get in
  const batches = await upcomingBatches(course.id);
  let batch: string | null = null;
  if (batches.length) {
    const b = batches.find((x) => x.id === batchId);
    if (!b) return { ok: false, error: "Please choose a batch." };
    if (b.seats_left === 0) return { ok: false, error: "That batch is full. Please choose another batch." };
    batch = b.id;
  }
  const q = await quote(course, code, user.id);
  if (!q.ok) return { ok: false, error: q.error };
  const full = q.finalPaise, min = Math.min(MIN_ENROL, full), now = pay == null ? full : Math.round(Number(pay) * 100);
  if (!(now >= min)) return { ok: false, error: `Please pay at least ₹${(min / 100).toLocaleString("en-IN")} to enrol.` };
  if (now > full) return { ok: false, error: `The full fee is ₹${(full / 100).toLocaleString("en-IN")}. Please enter that or less.` };

  const db = createAdminClient();
  let part: string | null = null;
  if (now < full) {
    part = newLinkCode();
    const { error: le } = await db.from("registration_links").insert({
      code: part, name: profile?.full_name || "Student", email: profile?.email ?? user.email ?? null, phone: profile?.phone ?? null, course_ids: [course.id], fee: full,
      expires_at: new Date(Date.now() + 2 * 86400_000).toISOString(), // only matters until the first payment
    });
    if (le) { console.error("part link", le); return { ok: false, error: "Could not start the payment. Please try again." }; }
  }
  const gst = gstOn(now), amount = now + gst;
  const { data: row, error } = await db.from("payments").insert({
    student_id: user.id, course_id: course.id, amount, gst_amount: gst, list_amount: amount + q.discountPaise, coupon_id: q.coupon?.id ?? null,
    batch_id: batch, link_code: part, currency: "INR", status: "created",
  }).select("id").single();
  if (error || !row) return { ok: false, error: "Could not start the payment. Please try again." };
  try {
    const order = await createOrder(amount, row.id, { payment_id: row.id, course: course.slug, student_id: user.id, coupon: q.coupon?.code ?? "", link: part ?? "" });
    await db.from("payments").update({ razorpay_order_id: order.id }).eq("id", row.id);
    return { ok: true, orderId: order.id, paymentId: row.id, amount, keyId: publicKeyId(), course: course.title, name: profile?.full_name ?? "", email: profile?.email ?? user.email ?? "", phone: profile?.phone ?? "" };
  } catch (e) {
    console.error("razorpay order", e);
    await db.from("payments").update({ status: "failed", error_description: "Could not create Razorpay order" }).eq("id", row.id);
    return { ok: false, error: "Payment gateway is not responding. Please try again in a minute." };
  }
}

// Renewing course access: the course's renewal fee + GST, for a student whose enrolment has an end date.
// Paid (lib/payments markOrderPaid), it adds the course's months from today, or from the end date if that's still ahead.
export async function startRenewal(slug: string): Promise<CheckoutResult> {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { ok: false, error: "Please sign in again." };
  if (!paymentsOpenFor()) return { ok: false, error: "Online payments are not switched on yet. Ask us through Help & support to extend your access." };
  const db = createAdminClient();
  const [{ data: course }, { data: profile }] = await Promise.all([
    db.from("courses").select("id, title, slug, validity_months, renewal_fee").eq("slug", slug).maybeSingle(),
    db.from("profiles").select("full_name, email, phone").eq("id", user.id).single(),
  ]);
  if (!course?.validity_months || !course.renewal_fee) return { ok: false, error: "This course can't be renewed online. Ask us through Help & support." };
  const { data: e } = await db.from("enrolments").select("id, access_until").eq("course_id", course.id).eq("student_id", user.id).eq("status", "active").maybeSingle();
  if (!e?.access_until) return { ok: false, error: "Your access to this course doesn't end, so there's nothing to renew." };
  const base = course.renewal_fee * 100, gst = gstOn(base), amount = base + gst;
  const { data: pay, error } = await db.from("payments").insert({ student_id: user.id, course_id: course.id, amount, list_amount: amount, gst_amount: gst, renewal: true, currency: "INR", status: "created" }).select("id").single();
  if (error || !pay) return { ok: false, error: "Could not start the payment. Please try again." };
  try {
    const order = await createOrder(amount, pay.id, { payment_id: pay.id, course: course.slug, student_id: user.id, renewal: "1" });
    await db.from("payments").update({ razorpay_order_id: order.id }).eq("id", pay.id);
    return { ok: true, orderId: order.id, paymentId: pay.id, amount, keyId: publicKeyId(), course: `${course.title}: ${course.validity_months} more months`, name: profile?.full_name ?? "", email: profile?.email ?? user.email ?? "", phone: profile?.phone ?? "" };
  } catch (err) {
    console.error("razorpay order", err);
    await db.from("payments").update({ status: "failed", error_description: "Could not create Razorpay order" }).eq("id", pay.id);
    return { ok: false, error: "Payment gateway is not responding. Please try again in a minute." };
  }
}
