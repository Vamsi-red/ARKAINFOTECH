"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

// A plain string in `nav` is a group heading (shown on wide screens; phones get one scrolling row of links).
export type Nav = ([string, string] | string)[];

export default function NavLinks({ nav }: { nav: Nav }) {
  const path = usePathname();
  // the most specific item that contains this page (so /trainer/batches/x highlights "My batches" at /trainer)
  const current = nav.flatMap((x) => (typeof x === "string" ? [] : [x[0]])).filter((h) => path === h || path.startsWith(h + "/")).sort((a, b) => b.length - a.length)[0];
  const on = useRef<HTMLAnchorElement>(null);
  // phones: the menu is one scrolling row, so bring the current item into view
  useEffect(() => { on.current?.scrollIntoView({ block: "nearest", inline: "center" }); }, [current]);
  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:pb-0" aria-label="Section navigation">
      {nav.map((x) => typeof x === "string"
        ? <p key={x} className="hidden px-3 pt-4 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 lg:block">{x}</p>
        : <Link key={x[0]} href={x[0]} ref={x[0] === current ? on : undefined} aria-current={x[0] === current ? "page" : undefined}
            className={`shrink-0 rounded-lg px-3 py-2 text-sm font-medium transition ${x[0] === current ? "bg-navy text-white" : "text-slate-600 hover:bg-mist hover:text-navy"}`}>{x[1]}</Link>)}
    </nav>
  );
}
