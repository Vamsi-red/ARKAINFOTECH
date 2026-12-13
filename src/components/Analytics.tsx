"use client";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

// GA4 + Microsoft Clarity. Both load only when their ID is set in the environment.
const GA = process.env.NEXT_PUBLIC_GA_ID;
const CLARITY = process.env.NEXT_PUBLIC_CLARITY_ID;

declare global { interface Window { gtag?: (...a: unknown[]) => void; clarity?: (...a: unknown[]) => void } }

// Send an event to GA4, and mark the Clarity recording with it so sessions can be filtered by what people did.
export function track(event: string, params: Record<string, unknown> = {}) {
  if (typeof window === "undefined") return;
  window.gtag?.("event", event, params);
  window.clarity?.("event", event);
}

export default function Analytics() {
  // Staff screens show students' personal data: never record or track them.
  const staff = /^\/(admin|manager|counsellor|trainer)(\/|$)/.test(usePathname() ?? "");
  // Arrived here by in-app navigation (e.g. right after login) with trackers already running: reload once without them.
  useEffect(() => { if (staff && (window.gtag || window.clarity)) window.location.reload(); }, [staff]);
  // WhatsApp / call / email taps anywhere on the site (they leave the page, so no form tracks them).
  useEffect(() => {
    if (staff) return;
    const onClick = (e: MouseEvent) => {
      const href = (e.target as Element | null)?.closest?.("a")?.getAttribute("href") ?? "";
      const method = href.includes("wa.me/") ? "whatsapp" : href.startsWith("tel:") ? "phone" : href.startsWith("mailto:") ? "email" : "";
      if (method) track("contact_click", { method, page: location.pathname });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [staff]);
  if (staff) return null;
  return (
    <>
      {GA ? (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA}`} strategy="afterInteractive" />
          <Script id="ga4" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}window.gtag=gtag;gtag('js',new Date());gtag('config','${GA}');`}
          </Script>
        </>
      ) : null}
      {CLARITY ? (
        <Script id="clarity" strategy="afterInteractive">
          {`(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y)})(window,document,"clarity","script","${CLARITY}");`}
        </Script>
      ) : null}
    </>
  );
}
