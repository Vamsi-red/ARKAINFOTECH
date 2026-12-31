"use client";
import { useActionState, useMemo, useState } from "react";
import Turnstile from "@/components/Turnstile";
import { registerDetails, registerPay, registerConfirm, type DetailsResult, type Receipt } from "@/app/actions/register";
import { trackEvent as track } from "@/lib/analytics";
import { BRANCHES, plainTitle as name } from "@/lib/branches";
import { MIN_ENROL, cgstOf, gstOn } from "@/lib/gst";

type Course = { id: string; slug: string; title: string; track: string; fee: number; mode: string };
type RzpResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RzpFailure = { error: { code?: string; description?: string } };
type RzpCtor = new (o: Record<string, unknown>) => { open(): void; on(e: string, cb: (r: RzpFailure) => void): void };

const loadScript = () => new Promise<boolean>((resolve) => {
  const w = window as unknown as { Razorpay?: RzpCtor };
  if (w.Razorpay) return resolve(true);
  const s = document.createElement("script");
  s.src = "https://checkout.razorpay.com/v1/checkout.js";
  s.onload = () => resolve(true); s.onerror = () => resolve(false);
  document.body.appendChild(s);
});
const rs = (paise: number) => "₹" + (paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const STEPS = ["Details", "Course & Pay", "Receipt"];

export default function Register({ prefill, tracks, courses, link, enabled, testMode, whatsapp }: {
  prefill: { name: string; email: string; phone: string }; tracks: { slug: string; name: string; branch: string }[]; courses: Course[];
  link: { code: string; fee: number; paid: number; balance: number; min: number; due: string | null; courses: string[] } | null; enabled: boolean; testMode: boolean; whatsapp: string;
}) {
  const [step, setStep] = useState(1);
  const [who, setWho] = useState<{ ticket: string; name: string; email: string; phone: string } | null>(null);
  const [state, action, pending] = useActionState(async (prev: DetailsResult | null, f: FormData) => {
    const r = await registerDetails(prev, f);
    if (r.ok) { setWho({ ticket: r.ticket, ...r.values }); setStep(2); track("registration_step", { step: 2, step_name: "course_pay" }); window.scrollTo({ top: 0, behavior: "smooth" }); }
    return r;
  }, null);

  const [branch, setBranch] = useState("");
  const [domain, setDomain] = useState("");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [fee, setFee] = useState(""); // ₹ agreed in counselling, before GST (no link)
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [amount, setAmount] = useState(link ? String(link.balance / 100) : ""); // rupees the student chooses to pay now (links only)

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!branch && !words.length) return []; // pick a branch first (or search everything)
    const inBranch = new Set(tracks.filter((t) => !branch || t.branch === branch).map((t) => t.slug));
    const hits = courses.filter((c) => inBranch.has(c.track) && (!domain || c.track === domain) && words.every((w) => `${c.title} ${c.mode}`.toLowerCase().includes(w)));
    // one card per course name: the lowest-fee version (Self-Paced); the BDA moves them to Mentor-Led from the lead page after payment
    const first = new Map<string, Course>();
    for (const c of [...hits].sort((a, b) => a.fee - b.fee)) if (!first.has(name(c.title))) first.set(name(c.title), c);
    return hits.filter((c) => first.get(name(c.title)) === c);
  }, [courses, tracks, branch, domain, q]);
  const domains = tracks.filter((t) => (!branch || t.branch === branch) && courses.some((c) => c.track === t.slug));
  const chosen = courses.filter((c) => picked.includes(c.id));
  const amt = Math.round(Number(amount) * 100) || 0;
  const amountErr = link && (amt < link.min ? `Minimum ${rs(link.min)}` : amt > link.balance ? `Maximum ${rs(link.balance)} (the balance)` : "");
  const list = link ? amt : chosen.reduce((a, c) => a + c.fee * 100, 0);
  const typed = Math.round(Number(fee) * 100) || 0;
  const base = link ? list : typed;
  const below = !link && typed > 0 && typed < list; // paid, but enrolled only after the counsellor confirms
  const gst = gstOn(base), cgst = cgstOf(gst), total = base + gst;
  const minFee = Math.min(MIN_ENROL, list || MIN_ENROL); // no link: at least ₹1,000 to enrol (or the whole fee if smaller)
  const items = link ? link.courses.map((t) => ({ item_name: t, quantity: 1 })) : chosen.map((c) => ({ item_id: c.slug, item_name: c.title, item_category: c.track, item_variant: c.mode, price: c.fee, quantity: 1 }));

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  async function pay() {
    if (!who) return setStep(1);
    if (!link && !picked.length) return setMsg("Please select at least one course.");
    if (amountErr) return setMsg(`Please enter a valid amount: ${amountErr}.`);
    if (!link && typed < minFee) return setMsg(`Please pay at least ${rs(minFee)} to enrol.`);
    setBusy(true); setMsg(null);
    track("begin_checkout", { currency: "INR", value: total / 100, items });
    const [ok, res] = await Promise.all([loadScript(), registerPay({ ticket: who.ticket, name: who.name, email: who.email, phone: who.phone, courseIds: picked, link: link?.code ?? "", amount: link ? amt / 100 : undefined, fee: link ? undefined : typed / 100 })]);
    if (!res.ok) { setBusy(false); setMsg(res.error); return; }
    const Razorpay = (window as unknown as { Razorpay?: RzpCtor }).Razorpay;
    if (!ok || !Razorpay) { setBusy(false); setMsg("Could not load Razorpay. Check your connection and try again."); return; }
    track("add_payment_info", { currency: "INR", value: res.amount / 100, payment_type: "razorpay", items });
    const rzp = new Razorpay({
      key: res.keyId, order_id: res.orderId, amount: res.amount, currency: "INR", name: "Arka Infotech", description: res.description,
      image: `${location.origin}/assets/favicon.png`, prefill: { name: res.name, email: res.email, contact: res.phone }, theme: { color: "#0b1f73" },
      handler: async (r: RzpResponse) => {
        setMsg("Confirming your payment…");
        const c = await registerConfirm(r.razorpay_order_id, r.razorpay_payment_id, r.razorpay_signature).catch(() => null);
        setBusy(false);
        if (!c?.ok) { setMsg(c?.error ?? "Payment received. Your receipt will appear in your portal shortly."); return; }
        setReceipt(c.receipt); setStep(3); setMsg(null); window.scrollTo({ top: 0, behavior: "smooth" });
        track("purchase", { transaction_id: `ARKA-${c.receipt.receiptNo}`, currency: "INR", value: c.receipt.total / 100, tax: c.receipt.gst / 100, items });
      },
      modal: { ondismiss: () => { track("checkout_cancelled", { course: "register" }); setBusy(false); setMsg("Payment cancelled. You can try again whenever you are ready."); } },
    });
    rzp.on("payment.failed", (r) => { track("payment_failed", { course: "register", reason: r.error.code, value: total / 100, currency: "INR" }); setBusy(false); setMsg(`Payment failed: ${r.error.description ?? "please try again"}.`); });
    rzp.open();
  }

  const v = state && !state.ok ? state.values : who ?? prefill;
  return (
    <div className="reg">
      <ol className="reg-steps" aria-label="Registration steps">{STEPS.map((s, i) => (
        <li key={s} className={step > i + 1 ? "done" : step === i + 1 ? "on" : ""} aria-current={step === i + 1 ? "step" : undefined}><span>{step > i + 1 ? "✓" : i + 1}</span>{s}</li>
      ))}</ol>

      {step === 1 ? (
        <form action={action} key={JSON.stringify(v)} className="reg-card" data-form-name="registration_details">
          <h2>1. Student contact details</h2>
          <p className="muted">Your receipt and portal access are sent to these details.</p>
          <input type="hidden" name="link" value={link?.code ?? ""} />
          <label className="reg-full">Student full name *<input data-clarity-mask="true" name="name" required maxLength={120} autoComplete="name" defaultValue={v.name} /></label>
          <label>Email address *<input data-clarity-mask="true" name="email" type="email" required maxLength={200} autoComplete="email" defaultValue={v.email} /></label>
          <label>Mobile number *<span className="reg-phone"><b>+91</b><input data-clarity-mask="true" name="phone" type="tel" inputMode="numeric" required maxLength={14} autoComplete="tel-national" placeholder="10-digit mobile" defaultValue={v.phone.replace(/^\+?91\s*/, "")} /></span></label>
          {state && !state.ok ? <p className="form-msg err-msg reg-full" role="alert">{state.error}</p> : null}
          <div className="reg-full"><Turnstile reset={state} /></div>
          <div className="reg-nav reg-full"><span className="muted">Secure, encrypted checkout by Razorpay</span>
            <button className="btn" disabled={pending}>{pending ? "Checking…" : "Continue →"}</button></div>
        </form>
      ) : null}

      {step === 2 && who ? (
        <div className="reg-card">
          <div className="reg-who"><span><b>{who.name}</b> ({who.email})<br />+91 {who.phone}</span>
            <button type="button" className="btn ghost" onClick={() => { setStep(1); setMsg(null); }}>← Edit</button></div>

          {link ? (
            <div className="reg-full"><h2>2. Your course</h2><p className="muted">Fee agreed with your counsellor.</p>
              <ul className="reg-locked">{link.courses.map((t) => <li key={t}>✓ {name(t)}</li>)}</ul>
              <div className="reg-sum reg-part">
                <p><span>Total course fee</span><span>{rs(link.fee)}</span></p>
                {link.paid ? <p className="reg-good"><span>Paid so far</span><span>{rs(link.paid)}</span></p> : null}
                <p><b>Balance</b><b>{rs(link.balance)}</b></p>
                {link.due ? <p className="muted"><span>Balance due by</span><span>{new Date(link.due + "T12:00:00+05:30").toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}</span></p> : null}
              </div>
              <label className="reg-amount">Amount to pay now (₹, before GST)
                <input type="number" inputMode="decimal" min={link.min / 100} max={link.balance / 100} step="1" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={amountErr ? true : undefined} />
                <small className={amountErr ? "reg-bad" : "muted"}>{amountErr || `Pay the full balance, or any amount from ${rs(link.min)}. Course access opens once the full fee is paid.`}</small></label>
            </div>
          ) : (
            <div className="reg-full">
              <div className="reg-head"><div><h2>2. Select course</h2><p className="muted">Choose your branch and the domain you&apos;re interested in, then pick one or more courses.</p></div><em>Selected: {picked.length}</em></div>
              <div className="reg-filters">
                <div className="reg-pills" role="group" aria-label="Your branch">{BRANCHES.map((b) => (
                  <button type="button" key={b} aria-pressed={branch === b} className={branch === b ? "on" : ""} onClick={() => { setBranch(branch === b ? "" : b); setDomain(""); }}>{b}</button>))}</div>
                {branch && domains.length ? <div className="reg-pills reg-chips" role="group" aria-label={`${branch} domains`}>
                  <button type="button" aria-pressed={!domain} className={!domain ? "on" : ""} onClick={() => setDomain("")}>All {branch} domains</button>
                  {domains.map((t) => <button type="button" key={t.slug} aria-pressed={domain === t.slug} className={domain === t.slug ? "on" : ""} onClick={() => setDomain(t.slug)}>{t.name}</button>)}</div> : null}
                <input type="search" aria-label="Search courses" placeholder="Search all courses…" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <div className="reg-list">{shown.length ? shown.map((c) => (
                <label key={c.id} className={`reg-course${picked.includes(c.id) ? " on" : ""}`}>
                  <span><b>{name(c.title)}</b><small>{tracks.find((t) => t.slug === c.track)?.name ?? ""}</small></span>
                  <input type="checkbox" checked={picked.includes(c.id)} onChange={() => toggle(c.id)} />
                </label>
              )) : <p className="muted">{!branch && !q.trim() ? "Choose your branch to see its courses."
                : branch && !domains.length ? <>Courses for {branch} are coming soon. {whatsapp ? <a className="link" href={whatsapp} target="_blank" rel="noopener">Talk to a counsellor</a> : "Talk to a counsellor"} about what&apos;s available.</>
                : "No courses match. Try another domain or search."}</p>}</div>
<label className="reg-amount">Enrollment fee (INR) *
                <span className="muted" style={{ fontWeight: 400 }}>Enter the fee agreed during counselling, or enrol now with at least {rs(minFee)} and pay the rest later. GST (9% CGST + 9% SGST) is added on top.</span>
                <span className="reg-phone"><b>₹</b><input type="number" inputMode="decimal" min={minFee / 100} step="1" required value={fee} onChange={(e) => setFee(e.target.value)} placeholder="Fee agreed with your counsellor" aria-label="Enrollment fee in rupees" /></span>
                {below ? <small className="muted">This is less than the full course fee, so it counts as a part payment: you&apos;re enrolled and get your login straight away, and the course unlocks once the rest is paid.</small> : null}
              </label>
            </div>
          )}

          <div className="reg-full reg-sum">
            <h2>3. Fee summary</h2>
            {!link && chosen.length ? chosen.map((c) => <p key={c.id}><span>{name(c.title)}</span></p>) : null}
            <p><span>{link ? "Paying now" : "Enrollment fee"}</span><span>{rs(base)}</span></p>
            <p><span>CGST (9%)</span><span>{rs(cgst)}</span></p>
            <p><span>SGST (9%)</span><span>{rs(gst - cgst)}</span></p>
            <p className="reg-total"><span>Total payable</span><span>{rs(total)}</span></p>
          </div>
          {testMode && enabled ? <p className="reg-full reg-test"><b>Test mode:</b> no real money is taken. Use UPI success@razorpay, or the Indian test card 5267 3181 8797 5449 (any future date and CVV).</p> : null}
          {msg ? <p className="form-msg err-msg reg-full" role="status">{msg}</p> : null}
          {!enabled ? <p className="form-msg err-msg reg-full">Online payments are being set up. Please message us on WhatsApp to enrol.</p> : null}
          <div className="reg-nav reg-full"><span className="muted">Pay with UPI, cards, net banking or wallets</span>
            <button type="button" className="btn" onClick={pay} disabled={busy || !enabled || !total || !!amountErr}>{busy ? "Opening secure checkout…" : `Pay ${rs(total)}`}</button></div>
          {whatsapp ? <p className="reg-full muted">Need help? <a className="link" href={whatsapp} target="_blank" rel="noopener">Message us on WhatsApp</a></p> : null}
        </div>
      ) : null}

      {step === 3 && receipt ? (
        <div className="reg-card reg-receipt">
          <div className="reg-head reg-full"><div><h2>Payment successful</h2><p className="muted">Receipt ARKA-{receipt.receiptNo} · {new Date(receipt.paidAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" })}</p></div><em className="paid">{receipt.part ? "Part paid" : "Paid"}</em></div>
          <div className="reg-full reg-sum">
            <p><span>Student</span><span>{receipt.name}</span></p>
            <p><span>Email / mobile</span><span>{receipt.email} · {receipt.phone}</span></p>
            {receipt.courses.map((t) => <p key={t}><span>Course</span><span>{name(t)}</span></p>)}
            <p><span>Course fee</span><span>{rs(receipt.base)}</span></p>
            <p><span>CGST (9%)</span><span>{rs(cgstOf(receipt.gst))}</span></p>
            <p><span>SGST (9%)</span><span>{rs(receipt.gst - cgstOf(receipt.gst))}</span></p>
            <p className="reg-total"><span>{receipt.part ? "Paid now" : "Total paid"}</span><span>{rs(receipt.total)}</span></p>
            {receipt.ref ? <p><span>Payment ref</span><span>{receipt.ref}</span></p> : null}
          </div>
          {receipt.part ? <div className="reg-full reg-test">
            <p><b>Paid so far {rs(receipt.part.paid)} of {rs(receipt.part.fee)}. Balance {rs(receipt.part.balance)}{receipt.part.due ? ` due by ${new Date(receipt.part.due + "T12:00:00+05:30").toLocaleDateString("en-IN", { day: "numeric", month: "long" })}` : ""}.</b></p>
            <p>Your course access opens once the full fee is paid. Pay the rest any time from this same link, all at once or in parts.</p>
            <p><a className="link" href={`/enrol/${receipt.part.code}`}>Pay the balance →</a></p></div>
          : <p className="reg-full reg-good"><b>Fully paid: you&apos;re enrolled and your courses are open in your portal.</b></p>}
          <p className="reg-full muted">A confirmation and your student login details have been emailed to {receipt.email} (check spam if you don&apos;t see them). You can also sign in with Google using that email.</p>
          <div className="reg-nav reg-full"><button type="button" className="btn ghost" onClick={() => window.print()}>Print receipt</button><a className="btn" href="/portal/courses">Go to my courses →</a></div>
        </div>
      ) : null}
    </div>
  );
}
