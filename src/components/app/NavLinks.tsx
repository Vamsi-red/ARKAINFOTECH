"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

// A plain string in `nav` is a group heading (shown on wide screens; phones get one scrolling row of links).
// Links before the first heading sit under "Overview" ("Menu" when the list has no headings at all).
export type Nav = ([string, string] | string)[];

// the most specific item that contains this page (so /trainer/batches/x highlights "My batches" at /trainer)
const currentOf = (nav: Nav, path: string) =>
  nav.flatMap((x) => (typeof x === "string" ? [] : [x[0]])).filter((h) => path === h || path.startsWith(h + "/")).sort((a, b) => b.length - a.length)[0];

// Heading icons (24px stroke paths); anything not listed gets a dot.
const ICONS: Record<string, string> = {
  Overview: "M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9",
  Menu: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  Sales: "M3 17l6-6 4 4 8-8M15 7h6v6",
  Academics: "M2 8l10-5 10 5-10 5zM6 10v5c3 3 9 3 12 0v-5",
  Students: "M16 20v-2a4 4 0 0 0-8 0v2M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M22 20v-2a3 3 0 0 0-3-3M2 20v-2a3 3 0 0 1 3-3",
  Finance: "M3 6h18v12H3zM3 10h18M7 15h3",
  Website: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18",
  People: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M3 20v-1a5 5 0 0 1 10 0v1M16 11a3 3 0 1 0 0-6M21 20v-1a5 5 0 0 0-4-4.9",
  Insights: "M4 20V10M10 20V4M16 20v-7M22 20H2",
};
const Icon = ({ d }: { d?: string }) => d
  ? <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
  : <span className="mx-1.5 size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />;

export default function NavLinks({ nav }: { nav: Nav }) {
  const path = usePathname(), current = currentOf(nav, path);
  const items: Nav = typeof nav[0] === "string" ? nav : [nav.some((x) => typeof x === "string") ? "Overview" : "Menu", ...nav];
  // the group holding the current page gets a blue heading
  let group = "", currentGroup = "";
  for (const x of items) { if (typeof x === "string") group = x; else if (x[0] === current) currentGroup = group; }
  const on = useRef<HTMLAnchorElement>(null);
  // phones: the menu is one scrolling row, so bring the current item into view
  useEffect(() => { on.current?.scrollIntoView({ block: "nearest", inline: "center" }); }, [current]);
  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:gap-0.5 lg:pb-0" aria-label="Section navigation">
      {items.map((x) => typeof x === "string"
        ? <p key={x} className={`hidden items-center gap-2.5 px-3 pt-5 pb-2 text-xs font-semibold uppercase tracking-[.12em] first:pt-2 lg:flex ${x === currentGroup ? "text-brand-600" : "text-slate-500"}`}><Icon d={ICONS[x]} />{x}</p>
        : <Link key={x[0]} href={x[0]} ref={x[0] === current ? on : undefined} aria-current={x[0] === current ? "page" : undefined}
            className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm transition lg:rounded-l-none lg:border-l-[3px] lg:text-[15px] ${x[0] === current ? "bg-blue-50 font-semibold text-brand-600 lg:border-brand-600" : "text-slate-700 hover:bg-slate-50 hover:text-navy lg:border-transparent"}`}>
            <svg viewBox="0 0 24 24" className="hidden size-3.5 shrink-0 text-slate-400 lg:block" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            {x[1]}</Link>)}
    </nav>
  );
}

// "Area / Page" above the page title, from the same menu.
export function Crumb({ area, nav }: { area: string; nav: Nav }) {
  const path = usePathname(), current = currentOf(nav, path);
  const label = nav.find((x): x is [string, string] => typeof x !== "string" && x[0] === current)?.[1];
  const home = nav.find((x): x is [string, string] => typeof x !== "string")?.[0];
  return (
    <p className="mb-2 text-sm text-slate-500">
      {home && label && current !== home ? <><Link href={home} className="hover:text-navy">{area}</Link> / <span>{label}</span></> : <span>{area}{label ? ` / ${label}` : ""}</span>}
    </p>
  );
}
