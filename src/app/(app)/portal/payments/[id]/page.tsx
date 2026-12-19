import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Status, paise, when } from "@/components/app/ui";
import PurchaseEvent from "@/components/app/PurchaseEvent";
import { courseItem } from "@/lib/analytics";
import AutoRefresh from "@/components/app/AutoRefresh";

export const metadata: Metadata = { title: "Payment status" };

export default async function PaymentStatus({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { profile } = await requireStudent();
  const sb = await createClient();
  const { data: p } = await sb.from("payments").select("*, courses(title, slug, mode, track, fee)").eq("id", id).eq("student_id", profile.id).maybeSingle();
  if (!p) notFound();
  const paid = p.status === "paid", failed = p.status === "failed";
  return (
    <div className="mx-auto max-w-xl">
      <div className="card text-center">
        <div className={`mx-auto mb-4 grid h-16 w-16 place-items-center rounded-full text-3xl ${paid ? "bg-emerald-50 text-emerald-600" : failed ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-600"}`} aria-hidden="true">{paid ? "✓" : failed ? "✕" : "…"}</div>
        <h1 className="h1">{paid ? "Payment successful" : failed ? "Payment failed" : "Confirming your payment"}</h1>
        <p className="muted mt-2">
          {paid && p.fee_review === "needed" ? "Payment received. Your counsellor will confirm the agreed fee and open your course shortly." : paid && p.fee_review === "rejected" ? "This fee wasn't approved. Arka will contact you about a refund." : paid ? `You are now enrolled in ${p.courses?.title}.` : failed ? (p.error_description || "The payment did not go through. No money was taken, or it will be refunded automatically by your bank.")
            : "We are waiting for confirmation from Razorpay. This page updates by itself."}
        </p>
        <dl className="mt-6 grid grid-cols-2 gap-y-2 text-left text-sm">
          <dt className="text-slate-500">Course</dt><dd className="font-semibold">{p.courses?.title}{p.course_ids && p.course_ids.length > 1 ? ` + ${p.course_ids.length - 1} more` : ""}</dd>
          <dt className="text-slate-500">Amount</dt><dd className="font-semibold">{paise(p.amount)}</dd>
          <dt className="text-slate-500">Status</dt><dd><Status s={p.status} /></dd>
          <dt className="text-slate-500">Date</dt><dd>{when(p.paid_at ?? p.created_at)}</dd>
          {p.razorpay_payment_id ? <><dt className="text-slate-500">Payment ID</dt><dd className="font-mono text-xs">{p.razorpay_payment_id}</dd></> : null}
          <dt className="text-slate-500">Order ID</dt><dd className="font-mono text-xs">{p.razorpay_order_id}</dd>
        </dl>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {paid && p.receipt_no ? <a className="btn-ghost" href={`/receipt/${p.id}`} target="_blank" rel="noopener">Download receipt</a> : null}
          {paid && !p.fee_review?.match(/needed|rejected/) ? <a className="btn" href={`/portal/courses/${p.courses?.slug}`}>Start learning</a> : failed ? <a className="btn" href={`/checkout/${p.courses?.slug}`}>Try again</a> : null}
          <a className="btn-ghost" href="/portal/payments">All payments</a>
        </div>
      </div>
      {paid ? <PurchaseEvent id={p.id} value={p.amount / 100} item={p.courses ? { ...courseItem(p.courses), price: p.amount / 100 } : null} /> : null}
      {!paid && !failed ? <AutoRefresh seconds={4} /> : null}
    </div>
  );
}
