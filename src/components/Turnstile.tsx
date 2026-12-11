"use client";
import { useEffect, useRef } from "react";

type TS = { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id: string) => void; remove: (id: string) => void };
declare global { interface Window { turnstile?: TS } }
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
let loading: Promise<void> | null = null;
const load = () => (loading ??= new Promise<void>((ok, fail) => {
  const s = document.createElement("script");
  s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  s.async = true; s.onload = () => ok(); s.onerror = () => { loading = null; fail(); };
  document.head.appendChild(s);
}));

// Invisible for most people; shows a checkbox only when Cloudflare is unsure.
// Adds a hidden "cf-turnstile-response" field to the surrounding form. `reset` changes → fresh token.
export default function Turnstile({ reset }: { reset?: unknown }) {
  const box = useRef<HTMLDivElement>(null), id = useRef<string>("");
  useEffect(() => {
    if (!SITE_KEY) return;
    let gone = false;
    load().then(() => { if (!gone && box.current && window.turnstile) id.current = window.turnstile.render(box.current, { sitekey: SITE_KEY, appearance: "interaction-only", size: "flexible" }); }).catch(() => {});
    return () => { gone = true; if (id.current) window.turnstile?.remove(id.current); id.current = ""; };
  }, []);
  useEffect(() => { if (reset && id.current) window.turnstile?.reset(id.current); }, [reset]);
  return SITE_KEY ? <div ref={box} className="cf-turnstile-box" /> : null;
}
