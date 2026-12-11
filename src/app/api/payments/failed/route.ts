import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { markOrderFailed } from "@/lib/payments";

// Records a failed attempt reported by checkout. Never overrides a paid order.
export async function POST(req: NextRequest) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const orderId = String(body.order_id ?? "");
  const { data: pay } = await sb.from("payments").select("id").eq("razorpay_order_id", orderId).eq("student_id", user.id).maybeSingle();
  if (!pay) return NextResponse.json({ error: "not found" }, { status: 404 });
  const clip = (v: unknown) => (v == null ? null : String(v).slice(0, 300));
  await markOrderFailed(orderId, clip(body.payment_id), clip(body.code), clip(body.description));
  return NextResponse.json({ ok: true });
}
