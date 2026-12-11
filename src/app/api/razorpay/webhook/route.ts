import { NextResponse, type NextRequest } from "next/server";
import { verifyWebhookSignature } from "@/lib/razorpay";
import { markOrderFailed, markOrderPaid } from "@/lib/payments";

// Razorpay → server notification (set in Razorpay Dashboard → Webhooks, events:
// payment.captured, payment.failed, order.paid). Source of truth if the browser closes mid-payment.
type Payment = { id: string; order_id: string; amount: number; method?: string; error_code?: string; error_description?: string };

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature") ?? "")) {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }
  const evt = JSON.parse(raw) as { event: string; payload: { payment?: { entity: Payment } } };
  const p = evt.payload.payment?.entity;
  if (p?.order_id) {
    if (evt.event === "payment.captured" || evt.event === "order.paid") await markOrderPaid(p.order_id, p.id, p.method, p.amount);
    else if (evt.event === "payment.failed") await markOrderFailed(p.order_id, p.id, p.error_code, p.error_description);
  }
  return NextResponse.json({ ok: true });
}
