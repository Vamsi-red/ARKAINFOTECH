"use client";
import { useEffect } from "react";
import { trackEvent } from "@/lib/analytics";

// Shown if a public page fails to load (e.g. the database is briefly unreachable).
export default function SiteError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => { trackEvent("js_error", { message: String(error?.message ?? "error").slice(0, 100), page: location.pathname, boundary: true }); }, [error]);
  return (
    <section className="ph wrap" style={{ paddingTop: 160 }}>
      <h1 className="reveal in" style={{ fontSize: 44 }}>Something went wrong</h1>
      <p className="lede">Please try again in a moment. If it keeps happening, message us on WhatsApp at 8688872742.</p>
      <div className="btn-row"><button className="btn" onClick={reset}>Try again</button><a className="btn ghost" href="/">Back home</a></div>
    </section>
  );
}
