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

export const metadata: Metadata = { title: "Checkout" };

export default async function Checkout({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ code?: string; batch?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const keep = new URLSearchParams(Object.entries({ code: sp.code, batch: sp.batch }).filter(([, v]) => v) as [string, string][]).toString();
  const here = `/checkout/${slug}${keep ? `?${keep}` : ""}`;
  const { profile } = await requireStudent(here); // keep a referral code through sign-in
  if (!profile.phone && profile.role === "student") redirect(`/portal/profile?next=${encodeURIComponent(here)}`); // Google sign-ups have none; WhatsApp + dues need it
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
        {razorpayTestMode() && paymentsOpenFor(profile.role) ? <p className="mb-3 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900"><b>Test mode</b> (only staff see this): no real money. Card 4111 1111 1111 1111, any future date and CVV, or UPI success@razorpay.</p> : null}
        <CheckoutButton slug={course.slug} fee={course.fee} originalFee={course.original_fee} enabled={paymentsOpenFor(profile.role)} title={course.title} email={profile.email ?? ""}
          batches={batches} initialBatch={sp.batch} initialCode={sp.code} initialApplied={initialApplied} initialCodeError={pre && !pre.ok ? pre.error : null}
          whatsapp={whatsapp ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(`Hi Arka Infotech, I would like to enrol in ${course.title} (${inr(course.fee)}).`)}` : ""} />
        <p className="mt-4 text-center text-xs text-slate-400">Payments processed by Razorpay. We never see your card or UPI details.</p>
      </div>
    </div>
  );
}
