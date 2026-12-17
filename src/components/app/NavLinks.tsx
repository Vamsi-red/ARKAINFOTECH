"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export default function NavLinks({ nav }: { nav: [string, string][] }) {
  const path = usePathname();
  // the most specific item that contains this page (so /trainer/batches/x highlights "My batches" at /trainer)
  const current = nav.map(([h]) => h).filter((h) => path === h || path.startsWith(h + "/")).sort((a, b) => b.length - a.length)[0];
  const on = useRef<HTMLAnchorElement>(null);
  // phones: the menu is one scrolling row, so bring the current item into view
  useEffect(() => { on.current?.scrollIntoView({ block: "nearest", inline: "center" }); }, [current]);
  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:pb-0" aria-label="Section navigation">
      {nav.map(([href, label]) => (
        <Link key={href} href={href} ref={href === current ? on : undefined} aria-current={href === current ? "page" : undefined}
          className={`shrink-0 rounded-lg px-3 py-2 text-sm font-medium transition ${href === current ? "bg-navy text-white" : "text-slate-600 hover:bg-mist hover:text-navy"}`}>{label}</Link>
      ))}
    </nav>
  );
}
