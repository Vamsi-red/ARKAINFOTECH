import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { verifyPaymentSignature } from "@/lib/razorpay";
import { markOrderPaid } from "@/lib/payments";

// Called by the browser right after Razorpay checkout succeeds. The signature proves the
// payment belongs to our order; the webhook does the same job if this call never arrives.
export async function POST(req: NextRequest) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const orderId = String(body.razorpay_order_id ?? ""), paymentId = String(body.razorpay_payment_id ?? ""), sig = String(body.razorpay_signature ?? "");
  if (!orderId || !paymentId || !sig) return NextResponse.json({ error: "missing fields" }, { status: 400 });

  const { data: pay } = await sb.from("payments").select("id").eq("razorpay_order_id", orderId).eq("student_id", user.id).maybeSingle();
  if (!pay) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!verifyPaymentSignature(orderId, paymentId, sig)) return NextResponse.json({ error: "bad signature" }, { status: 400 });

  await markOrderPaid(orderId, paymentId);
  return NextResponse.json({ ok: true, paymentId: pay.id });
}
