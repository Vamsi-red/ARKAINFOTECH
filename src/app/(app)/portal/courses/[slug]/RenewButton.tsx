"use client";
import { useState } from "react";
import { startRenewal } from "@/app/actions/checkout";

type RzpResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RzpFailure = { error: { code?: string; description?: string; metadata?: { payment_id?: string } } };
type Rzp = new (o: Record<string, unknown>) => { open(): void; on(e: string, cb: (r: RzpFailure) => void): void };

const loadScript = () => new Promise<boolean>((resolve) => {
  if ((window as { Razorpay?: Rzp }).Razorpay) return resolve(true);
  const s = document.createElement("script");
  s.src = "https://checkout.razorpay.com/v1/checkout.js";
  s.onload = () => resolve(true); s.onerror = () => resolve(false);
  document.body.appendChild(s);
});

// Renew course access: the same Razorpay checkout as buying a course (verify, then the payment page).
export default function RenewButton({ slug, label }: { slug: string; label: string }) {
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<string | null>(null);
  async function pay() {
    setBusy(true); setMsg(null);
    const [ok, res] = await Promise.all([loadScript(), startRenewal(slug)]);
    const Razorpay = (window as { Razorpay?: Rzp }).Razorpay;
    if (!res.ok) { setBusy(false); setMsg(res.error); return; }
    if (!ok || !Razorpay) { setBusy(false); setMsg("Could not load Razorpay. Check your connection and try again."); return; }
    const post = (url: string, body: unknown) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const rzp = new Razorpay({
      key: res.keyId, order_id: res.orderId, amount: res.amount, currency: "INR", name: "Arka Infotech", description: res.course, image: `${location.origin}/assets/favicon.png`,
      prefill: { name: res.name, email: res.email, contact: res.phone }, theme: { color: "#0b1f73" },
      handler: async (r: RzpResponse) => { setMsg("Confirming your payment…"); await post("/api/payments/verify", r).catch(() => null); location.href = `/portal/payments/${res.paymentId}`; },
      modal: { ondismiss: () => { setBusy(false); setMsg("Payment cancelled. You can try again whenever you're ready."); } },
    });
    rzp.on("payment.failed", async (r) => {
      await post("/api/payments/failed", { order_id: res.orderId, payment_id: r.error.metadata?.payment_id ?? null, code: r.error.code, description: r.error.description }).catch(() => null);
      location.href = `/portal/payments/${res.paymentId}`;
    });
    rzp.open();
  }
  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" className="btn" onClick={pay} disabled={busy}>{busy ? "Opening secure checkout…" : label}</button>
      {msg ? <span role="status" className="text-sm text-slate-600">{msg}</span> : null}
    </span>
  );
}
