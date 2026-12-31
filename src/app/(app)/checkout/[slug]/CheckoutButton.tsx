"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { previewCode, startCheckout } from "@/app/actions/checkout";
import { trackEvent as track, type courseItem } from "@/lib/analytics";
import { MIN_ENROL, cgstOf, gstOn } from "@/lib/gst";
import { paise as rs } from "@/components/app/ui";

type RzpResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RzpFailure = { error: { code?: string; description?: string; metadata?: { order_id?: string; payment_id?: string } } };
declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => { open(): void; on(e: string, cb: (r: RzpFailure) => void): void } } }
type BatchOpt = { id: string; label: string; schedule: string; left: number | null };

const loadScript = () => new Promise<boolean>((resolve) => {
  if (window.Razorpay) return resolve(true);
  const s = document.createElement("script");
  s.src = "https://checkout.razorpay.com/v1/checkout.js";
  s.onload = () => resolve(true); s.onerror = () => resolve(false);
  document.body.appendChild(s);
});
export default function CheckoutButton({ item, slug, fee, enabled, title, email, batches, initialBatch, initialCode, whatsapp, initialApplied, initialCodeError }: { item: ReturnType<typeof courseItem>;
  slug: string; fee: number; enabled: boolean; title: string; email: string;
  batches: BatchOpt[]; initialBatch?: string; initialCode?: string; whatsapp: string;
  initialApplied?: { code: string; final: number; discount: number; label: string } | null; initialCodeError?: string | null;
}) {
  const router = useRouter();
  const open = batches.filter((b) => b.left !== 0);
  const [batch, setBatch] = useState(open.find((b) => b.id === initialBatch)?.id ?? open[0]?.id ?? "");
  const [code, setCode] = useState(initialCode ?? "");
  // referral links (?code=…) arrive already priced by the server
  const [applied, setApplied] = useState<{ code: string; final: number; discount: number; label: string } | null>(initialApplied ?? null);
  const [codeMsg, setCodeMsg] = useState<string | null>(initialCodeError ?? null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const total = applied?.final ?? fee;
  // pay now: the full price, or any amount from ₹1,000 (before GST); the server checks it again
  const [part, setPart] = useState<string | null>(null); // null = the full price, even after a code changes it
  const full = total * 100, min = Math.min(MIN_ENROL, full);
  const now = part === null ? full : Math.round(Number(part) * 100) || 0;
  const amountErr = now < min ? `Please pay at least ${rs(min)}` : now > full ? `The full fee is ${rs(full)}` : "";
  const gst = gstOn(now), cgst = cgstOf(gst);

  async function apply(c = code) {
    if (!c.trim()) { setApplied(null); setCodeMsg(null); return; }
    const r = await previewCode(slug, c);
    if (r.ok) { setApplied({ code: c.trim().toUpperCase(), final: r.final, discount: r.discount, label: r.label }); setCodeMsg(null); }
    else { setApplied(null); setCodeMsg(r.error); }
  }

  async function pay() {
    if (batches.length && !batch) { setMsg("All batches are full. Message us on WhatsApp to join the waiting list."); return; }
    if (amountErr) { setMsg(`${amountErr}.`); return; }
    setBusy(true); setMsg(null);
    const items = [{ ...item, price: total, ...(applied?.code ? { coupon: applied.code } : {}) }];
    track("begin_checkout", { currency: "INR", value: total, coupon: applied?.code, items });
    const [ok, res] = await Promise.all([loadScript(), startCheckout(slug, batch || null, applied?.code ?? null, now / 100)]);
    if (!res.ok) { setBusy(false); if (res.enrolledSlug) router.push(`/portal/courses/${res.enrolledSlug}`); else setMsg(res.error); return; }
    if (!ok || !window.Razorpay) { setBusy(false); setMsg("Could not load Razorpay. Check your connection and try again."); return; }
    track("add_payment_info", { currency: "INR", value: total, payment_type: "razorpay", items });
    const post = (url: string, body: unknown) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const rzp = new window.Razorpay({
      key: res.keyId, order_id: res.orderId, amount: res.amount, currency: "INR",
      name: "Arka Infotech", description: res.course, image: `${location.origin}/assets/favicon.png`,
      prefill: { name: res.name, email: res.email, contact: res.phone }, notes: { course: slug },
      theme: { color: "#0b1f73" },
      handler: async (r: RzpResponse) => {
        setMsg("Confirming your payment…");
        await post("/api/payments/verify", r).catch(() => null);
        router.push(`/portal/payments/${res.paymentId}`);
      },
      modal: { ondismiss: () => { track("checkout_cancelled", { course: slug }); setBusy(false); setMsg("Payment cancelled. You can try again whenever you are ready."); } },
    });
    rzp.on("payment.failed", async (r) => {
      track("payment_failed", { course: slug, reason: r.error.code, value: total, currency: "INR" });
      await post("/api/payments/failed", { order_id: res.orderId, payment_id: r.error.metadata?.payment_id ?? null, code: r.error.code, description: r.error.description }).catch(() => null);
      router.push(`/portal/payments/${res.paymentId}`);
    });
    rzp.open();
  }

  return (
    <div className="space-y-4">
      {batches.length ? (
        <fieldset>
          <legend className="label">Choose your batch</legend>
          <div className="space-y-2">{batches.map((b) => (
            <label key={b.id} className={`flex cursor-pointer items-start gap-3 rounded-xl p-3 ring-1 ${b.left === 0 ? "cursor-not-allowed opacity-50 ring-line" : batch === b.id ? "ring-2 ring-brand" : "ring-line"}`}>
              <input type="radio" name="batch" className="mt-1" value={b.id} disabled={b.left === 0} checked={batch === b.id} onChange={() => setBatch(b.id)} />
              <span className="text-sm"><b className="block text-navy">{b.label}</b>{b.schedule ? <span className="text-slate-500">{b.schedule} · </span> : null}
                <span className={b.left !== null && b.left <= 5 ? "font-semibold text-red-600" : "text-slate-500"}>{b.left === null ? "Open" : b.left === 0 ? "Full" : `${b.left} seat${b.left === 1 ? "" : "s"} left`}</span></span>
            </label>
          ))}</div>
        </fieldset>
      ) : null}

      <div>
        <p className="label">Coupon or referral code</p>
        <div className="flex gap-2">
          <input className="input uppercase" value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. ARKA10" aria-label="Coupon code" maxLength={30} />
          <button type="button" className="btn-ghost shrink-0" onClick={() => apply()}>Apply</button>
        </div>
        {applied ? <p className="mt-1 text-sm text-emerald-700">✓ {applied.code}: {applied.label}</p> : null}
        {codeMsg ? <p role="alert" className="mt-1 text-sm text-red-700">{codeMsg}</p> : null}
      </div>

      {full > min ? (
        <label className="block">
          <span className="label">Amount to pay now (₹, before GST)</span>
          <input className="input" type="number" inputMode="numeric" min={min / 100} max={full / 100} step="1" value={part ?? String(total)}
            onChange={(e) => setPart(e.target.value)} aria-invalid={amountErr ? true : undefined} />
          <span className={`mt-1 block text-xs ${amountErr ? "text-red-700" : "text-slate-500"}`}>{amountErr || `Pay the full fee, or enrol now with any amount from ${rs(min)}. Your classes and materials unlock once the full fee is paid.`}</span>
        </label>
      ) : null}

      <div className="space-y-1 border-t border-line pt-4 text-sm">
        <p className="mb-2 font-semibold text-navy">{title}</p>
        <p className="flex justify-between"><span className="text-slate-500">Course fee</span><span>{rs(fee * 100)}</span></p>
        {applied ? <p className="flex justify-between text-emerald-700"><span>Code {applied.code}</span><span>−{rs(applied.discount * 100)}</span></p> : null}
        {now < full ? <p className="flex justify-between"><span className="text-slate-500">Paying now</span><span>{rs(now)}</span></p> : null}
        <p className="flex justify-between"><span className="text-slate-500">CGST (9%)</span><span>{rs(cgst)}</span></p>
        <p className="flex justify-between"><span className="text-slate-500">SGST (9%)</span><span>{rs(gst - cgst)}</span></p>
        <p className="flex justify-between border-t border-line pt-2 text-base font-bold text-navy"><span>{now < full ? "Total to pay now" : "Total"}</span><span>{rs(now + gst)}</span></p>
        {now < full && !amountErr ? <p className="text-slate-500">Balance {rs(full - now)} + GST, to pay later from your portal, all at once or in parts.</p> : null}
      </div>
      <p className="muted">Signed in as {email}. Pay securely with UPI, cards, net banking or wallets.</p>
      <button className="btn w-full py-3 text-base" onClick={pay} disabled={busy || !enabled || !!amountErr}>{busy ? "Opening secure checkout…" : `Pay ${rs(now + gst)}`}</button>
      {!enabled ? <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">Online payments are being set up. You can enrol on WhatsApp right now.</p> : null}
      {msg ? <p role="status" className="text-sm text-slate-600">{msg}</p> : null}
      {whatsapp ? <a className="btn-ghost w-full" href={whatsapp} target="_blank" rel="noopener">Enrol via WhatsApp instead</a> : null}
    </div>
  );
}
