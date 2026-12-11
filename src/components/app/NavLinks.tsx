"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function NavLinks({ nav }: { nav: [string, string][] }) {
  const path = usePathname();
  const active = (href: string) => path === href || (href.split("/").length > 2 && path.startsWith(href + "/"));
  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:pb-0" aria-label="Section navigation">
      {nav.map(([href, label]) => (
        <Link key={href} href={href} aria-current={active(href) ? "page" : undefined}
          className={`shrink-0 rounded-lg px-3 py-2 text-sm font-medium transition ${active(href) ? "bg-navy text-white" : "text-slate-600 hover:bg-mist hover:text-navy"}`}>{label}</Link>
      ))}
    </nav>
  );
}
