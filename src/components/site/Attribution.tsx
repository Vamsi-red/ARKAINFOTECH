"use client";
import { useEffect } from "react";

// First-touch lead source: remembers how a visitor first arrived (UTM tags, referring site,
// landing page, referral code) for 60 days in a cookie the server reads when they enquire or sign up.
export default function Attribution() {
  useEffect(() => {
    if (document.cookie.split("; ").some((c) => c.startsWith("arka_src="))) return;
    const p = new URLSearchParams(location.search);
    let ref = "";
    try { const h = new URL(document.referrer).hostname; if (h && h !== location.hostname) ref = h; } catch {}
    const v = {
      s: p.get("utm_source") ?? "", m: p.get("utm_medium") ?? "", c: p.get("utm_campaign") ?? p.get("code") ?? "",
      r: ref, l: (location.pathname + location.search).slice(0, 200),
    };
    document.cookie = `arka_src=${encodeURIComponent(JSON.stringify(v))}; Max-Age=${60 * 86400}; Path=/; SameSite=Lax; Secure`;
  }, []);
  return null;
}
