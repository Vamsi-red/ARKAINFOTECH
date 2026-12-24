"use client";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

// Unread notifications, re-checked on every page change (path or query, e.g. after a form) and every 2 minutes;
// the sidebar itself doesn't re-render on navigation.
export default function Bell({ href }: { href: string }) {
  const at = `${usePathname()}?${useSearchParams()}`;
  const [n, setN] = useState(0);
  useEffect(() => {
    const load = () => fetch("/api/notifications").then((r) => (r.ok ? r.json() : { unread: 0 })).then((d) => setN(d.unread ?? 0)).catch(() => {});
    load();
    const t = setInterval(load, 120_000);
    return () => clearInterval(t);
  }, [at]);
  return (
    <a href={href} className="relative inline-flex size-9 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-mist hover:text-navy" aria-label={n ? `Notifications, ${n} unread` : "Notifications"} title="Notifications">
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
      {n ? <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-[11px] font-bold leading-5 text-white">{n > 99 ? "99+" : n}</span> : null}
    </a>
  );
}
