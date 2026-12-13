import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { after } from "next/server";
import { noteCheckout } from "@/lib/hot-lead";
import { createClient } from "@/lib/supabase/server";
import { paymentsOpenFor, razorpayTestMode } from "@/lib/razorpay";
import { inr } from "@/components/app/ui";
import CheckoutButton from "./CheckoutButton";
import { batchLabel, upcomingBatches } from "@/lib/sales";
import { previewCode } from "@/app/actions/checkout";
import { addPhoneAndContinue } from "@/app/actions/student";
import { courseItem } from "@/lib/analytics";
import { getTracks } from "@/lib/catalog";

export const metadata: Metadata = { title: "Checkout" };

export default async function Checkout({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ code?: string; batch?: string; phone_error?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const keep = new URLSearchParams(Object.entries({ code: sp.code, batch: sp.batch }).filter(([, v]) => v) as [string, string][]).toString();
  const here = `/checkout/${slug}${keep ? `?${keep}` : ""}`;
  const { profile } = await requireStudent(here); // keep a referral code through sign-in
  const needPhone = !profile.phone && profile.role === "student"; // Google sign-ups have none; WhatsApp + dues need it
  const sb = await createClient();
  const { data: course } = await sb.from("courses").select("*").eq("slug", slug).eq("published", true).maybeSingle();
  if (!course) notFound();
  const { data: enrolled } = await sb.from("enrolments").select("id").eq("course_id", course.id).eq("student_id", profile.id).eq("status", "active").maybeSingle();
  if (!enrolled && profile.role === "student") after(() => noteCheckout(profile, course)); // a counsellor follows up if they don't pay
  if (enrolled) redirect(`/portal/courses/${slug}`);
  const { data: c } = await sb.from("site_content").select("value").eq("key", "contact").maybeSingle();
  const whatsapp = (c?.value as { whatsapp?: string } | null)?.whatsapp ?? "";
  const pre = sp.code ? await previewCode(course.slug, sp.code) : null;
  const initialApplied = pre?.ok ? { code: sp.code!.trim().toUpperCase(), final: pre.final, discount: pre.discount, label: pre.label } : null;
  const trackName = (await getTracks()).find((t) => t.slug === course.track)?.name;
  const batches = (await upcomingBatches(course.id)).map((b) => ({ id: b.id, label: batchLabel(b), schedule: b.schedule, left: b.seats_left }));
  return (
    <div className="mx-auto grid min-h-screen max-w-5xl items-center gap-8 px-4 py-10 lg:grid-cols-[1.2fr_1fr]">
      <div>
        <a href={`/courses/${course.slug}`} className="text-sm text-slate-500 underline">← Back to course</a>
        <h1 className="h1 mt-4">{course.title}</h1>
        <p className="mt-2 text-slate-600">{course.summary}</p>
        <ul className="mt-6 space-y-2 text-sm">{[...course.included, "Instant access in your student portal", ...(course.duration ? [`Duration: ${course.duration}`] : [])].map((i) => (
          <li key={i} className="flex gap-2"><span className="text-emerald-600" aria-hidden="true">✓</span>{i}</li>))}</ul>
      </div>
      <div className="card">
        <p className="label">Order summary</p>
        {razorpayTestMode() && paymentsOpenFor() ? <p className="mb-3 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900"><b>Test mode:</b> payments are being tested, no real money is taken. Use UPI success@razorpay, or the Indian test card 5267 3181 8797 5449 (any future date and CVV).</p> : null}
        {needPhone ? (
          <form action={addPhoneAndContinue} className="space-y-3" data-form-name="checkout_phone">
            <input type="hidden" name="back" value={here} />
            <p className="font-semibold text-navy">One step before payment</p>
            <p className="text-sm text-slate-600">Add your phone / WhatsApp number. We use it to send your batch details, class links and payment receipts.</p>
            <label className="block"><span className="label">Phone / WhatsApp number</span>
              <input data-clarity-mask="true" className="input" name="phone" type="tel" inputMode="tel" autoComplete="tel" required maxLength={20} placeholder="e.g. 98765 43210" autoFocus aria-invalid={sp.phone_error ? true : undefined} /></label>
            {sp.phone_error ? <p role="alert" className="text-sm text-red-700">Please enter a valid phone number (at least 6 digits).</p> : null}
            <button className="btn w-full">Save and continue to payment</button>
          </form>
        ) : <CheckoutButton item={courseItem(course, trackName)} slug={course.slug} fee={course.fee} originalFee={course.original_fee} enabled={paymentsOpenFor()} title={course.title} email={profile.email ?? ""}
          batches={batches} initialBatch={sp.batch} initialCode={sp.code} initialApplied={initialApplied} initialCodeError={pre && !pre.ok ? pre.error : null}
          whatsapp={whatsapp ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(`Hi Arka Infotech, I would like to enrol in ${course.title} (${inr(course.fee)}).`)}` : ""} />}
        <p className="mt-4 text-center text-xs text-slate-400">Payments processed by Razorpay. We never see your card or UPI details.</p>
      </div>
    </div>
  );
}
