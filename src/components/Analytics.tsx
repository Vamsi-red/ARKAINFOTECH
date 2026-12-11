"use client";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

// GA4 + Microsoft Clarity. Both load only when their ID is set in the environment.
const GA = process.env.NEXT_PUBLIC_GA_ID;
const CLARITY = process.env.NEXT_PUBLIC_CLARITY_ID;

declare global { interface Window { gtag?: (...a: unknown[]) => void; clarity?: unknown } }

// Send a GA4 event (no-op when GA is not configured).
export function track(event: string, params: Record<string, unknown> = {}) {
  if (typeof window !== "undefined" && window.gtag) window.gtag("event", event, params);
}

export default function Analytics() {
  // Staff screens show students' personal data: never record or track them.
  const staff = /^\/(admin|manager)(\/|$)/.test(usePathname() ?? "");
  // Arrived here by in-app navigation (e.g. right after login) with trackers already running: reload once without them.
  useEffect(() => { if (staff && (window.gtag || window.clarity)) window.location.reload(); }, [staff]);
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
