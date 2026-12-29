"use client";
import Turnstile from "@/components/Turnstile";
import { useActionState, useEffect, useRef, useState } from "react";
import { submitEnquiry, type EnquiryState } from "@/app/actions/enquiry";
import { trackEvent as track } from "@/lib/analytics";
import type { OfferPopup as Offer } from "@/lib/content";
import Fireworks from "./Fireworks";

const KEY = "arka-offer-seen";
const endOf = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.parse(`${d}T23:59:59+05:30`) : 0);
const left = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60000));
  return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h ${m % 60}m`;
};

// Lead-capture offer popup. Opens on scroll depth, exit intent (desktop) or after a delay, whichever is first;
// or when anything with [data-offer-open] is clicked. Each visitor sees it once every `show_again_days`.
// `festive`: the New Year look (NewYear.tsx), a night sky with fireworks on the top of the card
export default function OfferPopup({ offer, courses, whatsapp, festive }: { offer: Offer; courses: { id: string; label: string }[]; whatsapp: string; festive?: boolean }) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(0);
  const [copied, setCopied] = useState(false);
  const [state, action, pending] = useActionState<EnquiryState, FormData>(submitEnquiry, null);
  const first = useRef<HTMLInputElement>(null);
  const ends = endOf(offer.ends_at);

  const close = () => { setOpen(false); localStorage.setItem(KEY, String(Date.now())); };

  useEffect(() => {
    const show = (force = false) => {
      if (!force) {
        const seen = Number(localStorage.getItem(KEY) || 0);
        if (Date.now() - seen < Number(offer.show_again_days || 3) * 864e5) return;
        if (document.body.classList.contains("menu-open")) return;
      }
      setOpen(true); setNow(Date.now());
      track("view_promotion", { promotion_name: offer.title });
    };
    const pct = Number(offer.scroll_percent || 45) / 100;
    const onScroll = () => { if (scrollY / Math.max(1, document.body.scrollHeight - innerHeight) >= pct) { show(); cleanup(); } };
    const onLeave = (e: MouseEvent) => { if (e.clientY <= 0 && !e.relatedTarget) { show(); cleanup(); } };
    const onClick = (e: MouseEvent) => { const t = (e.target as Element).closest("[data-offer-open]"); if (t) { e.preventDefault(); show(true); } };
    const timer = setTimeout(() => { show(); cleanup(); }, Number(offer.delay_seconds || 25) * 1000);
    function cleanup() { removeEventListener("scroll", onScroll); document.removeEventListener("mouseout", onLeave); clearTimeout(timer); }
    addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("mouseout", onLeave);
    document.addEventListener("click", onClick);
    return () => { cleanup(); document.removeEventListener("click", onClick); };
  }, [offer]);

  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const t = setInterval(() => setNow(Date.now()), 30000);
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    addEventListener("keydown", esc);
    document.documentElement.style.overflow = "hidden";
    return () => { clearInterval(t); removeEventListener("keydown", esc); document.documentElement.style.overflow = ""; };
  }, [open]);

  useEffect(() => { if (state?.ok) { localStorage.setItem(KEY, String(Date.now())); track("generate_lead", { form_name: "offer_popup", course_interest: "offer" }); } }, [state]);

  if (!open || (ends && now > ends)) return null;
  const code = offer.code.trim().toUpperCase();
  return (
    <div className="offer-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className={`offer${festive ? " ny" : ""}`} role="dialog" aria-modal="true" aria-labelledby="offer-title">
        <button type="button" className="offer-x" aria-label="Close offer" onClick={close}>✕</button>
        <div className="offer-top">
          {festive ? <><Fireworks /><span className="ny-gold">Happy New Year 2027</span></> : null}
          {offer.eyebrow ? <p className="offer-eyebrow">{offer.eyebrow}</p> : null}
          <h2 id="offer-title">{offer.title}</h2>
          {offer.subtitle ? <p className="offer-sub">{offer.subtitle}</p> : null}
          {code || ends ? (
            <div className="offer-meta">
              {code ? <span className="offer-code">{state?.ok ? code : "Code revealed after you claim"}</span> : null}
              {ends ? <span>Ends in {left(ends - now)}</span> : null}
            </div>
          ) : null}
        </div>
        <div className="offer-body">
          {state?.ok ? (
            <div className="offer-done" role="status">
              <p className="offer-done-h">You&apos;re in, {state.name?.split(" ")[0]}!</p>
              {code ? (
                <>
                  <p>Use this code at checkout:</p>
                  <button type="button" className="offer-bigcode" onClick={() => navigator.clipboard?.writeText(code).then(() => setCopied(true))}>{code} <small>{copied ? "Copied" : "Tap to copy"}</small></button>
                  <a className="btn" href={`/courses?code=${encodeURIComponent(code)}`}>Choose a course</a>
                </>
              ) : (
                <><p>Our team will call you shortly with batch dates and the offer details.</p><a className="btn" href="/courses">Browse courses</a></>
              )}
              {whatsapp ? <a className="offer-wa" href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(`Hi Arka Infotech, I just claimed the "${offer.title}" offer${state.courseLabel ? ` for ${state.courseLabel}` : ""}.`)}`} target="_blank" rel="noopener">Or chat with us on WhatsApp →</a> : null}
            </div>
          ) : (
            <form action={action} className="offer-form" data-form-name="offer_popup">
              <input type="hidden" name="source" value="offer" />
              <input type="hidden" name="message" value={`Claimed popup offer: ${offer.title}${code ? ` (${code})` : ""}`} />
              <input data-clarity-mask="true" ref={first} name="name" required maxLength={120} placeholder="Your full name *" aria-label="Your full name" autoComplete="name" />
              <input data-clarity-mask="true" name="phone" type="tel" required pattern="[0-9+ \-]{10,15}" maxLength={15} placeholder="10-digit mobile number *" aria-label="Mobile number" autoComplete="tel" />
              <input data-clarity-mask="true" name="email" type="email" required maxLength={200} placeholder="Email address *" aria-label="Email address" autoComplete="email" />
              <select name="course_id" required defaultValue="" aria-label="Interested program">
                <option value="" disabled>Select interested program *</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <input className="hp" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
              {state && !state.ok ? <p className="offer-err" role="alert">{state.error}</p> : null}
              <Turnstile reset={state} />
              <button className="btn offer-cta" disabled={pending}>{pending ? "Claiming…" : offer.button || "Claim the offer"}</button>
              <p className="offer-privacy">We only use your details to contact you about Arka courses. No spam.</p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
