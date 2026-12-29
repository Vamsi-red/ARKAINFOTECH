"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

// A plain string in `nav` is a group heading. Links before the first heading sit under "Overview" ("Menu" when the list has no headings at all).
export type Nav = ([string, string] | string)[];

// the most specific item that contains this page (so /trainer/batches/x highlights "My batches" at /trainer)
const currentOf = (nav: Nav, path: string) =>
  nav.flatMap((x) => (typeof x === "string" ? [] : [x[0]])).filter((h) => path === h || path.startsWith(h + "/")).sort((a, b) => b.length - a.length)[0];

// Heading icons (24px outlines, 1.8px line); anything not listed gets a dot.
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
  Career: "M4 8h16v11H4zM9 8V5h6v3M4 13h16",
  Practice: "M8 9l-4 3 4 3M16 9l4 3-4 3M13 6l-2 12",
  Learning: "M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h6z",
  Account: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1",
};
const Line = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

export default function NavLinks({ nav }: { nav: Nav }) {
  const path = usePathname(), current = currentOf(nav, path);
  const groups: { title: string; links: [string, string][] }[] = [];
  for (const x of nav) {
    if (typeof x === "string") groups.push({ title: x, links: [] });
    else (groups.at(-1) ?? groups[groups.push({ title: nav.some((y) => typeof y === "string") ? "Overview" : "Menu", links: [] }) - 1]).links.push(x);
  }
  const on = useRef<HTMLAnchorElement>(null);
  // a long menu scrolls: keep the current page in view
  useEffect(() => { on.current?.scrollIntoView({ block: "nearest" }); }, [current]);
  return (
    <nav className="nav" aria-label="Section navigation">
      {groups.map((g) => (
        <div key={g.title} className="nav-g">
          <p className={`nav-gt${g.links.some((l) => l[0] === current) ? " on" : ""}`}>{ICONS[g.title] ? <Line d={ICONS[g.title]} /> : <i className="mx-[5px] size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />}<span>{g.title}</span></p>
          <div className="sub"><span className="fly-t">{g.title}</span>
            {g.links.map(([href, label]) => href === "/auth/signout" ? ( // signing out is a POST, so it's a button in a form
              <form key={href} action={href} method="post"><button className="nav-btn" data-track="logout"><Line d="M9 6l6 6-6 6" /><span>{label}</span></button></form>) : (
              <Link key={href} href={href} ref={href === current ? on : undefined} aria-current={href === current ? "page" : undefined} className={href === current ? "on" : undefined}>
                <Line d="M9 6l6 6-6 6" /><span>{label}</span></Link>))}
          </div>
        </div>
      ))}
    </nav>
  );
}

// Top-bar menu button: closes the side menu to icons on wide screens (remembered on this device), slides it in on phones.
// The phone menu closes on a page change, on Escape and on a tap on the shade.
export function MenuButton() {
  const path = usePathname();
  const app = () => document.querySelector(".app");
  useEffect(() => { if (localStorage.getItem("side") === "closed" && innerWidth > 860) app()?.classList.add("collapsed"); }, []);
  useEffect(() => { app()?.classList.remove("open"); }, [path]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") app()?.classList.remove("open"); };
    addEventListener("keydown", esc); return () => removeEventListener("keydown", esc);
  }, []);
  const toggle = () => {
    if (innerWidth <= 860) { app()?.classList.toggle("open"); return; }
    localStorage.setItem("side", app()?.classList.toggle("collapsed") ? "closed" : "open");
  };
  return <>
    <button type="button" className="icon-btn" onClick={toggle} aria-label="Open or close the menu"><Line d="M4 7h16M4 12h16M4 17h16" /></button>
    <div className="shade" onClick={() => app()?.classList.remove("open")} aria-hidden="true" />
  </>;
}

// "Area / Page" above the page title, from the same menu.
export function Crumb({ area, nav }: { area: string; nav: Nav }) {
  const path = usePathname(), current = currentOf(nav, path);
  const label = nav.find((x): x is [string, string] => typeof x !== "string" && x[0] === current)?.[1];
  const home = nav.find((x): x is [string, string] => typeof x !== "string")?.[0];
  return (
    <p className="mb-1.5 text-[12.5px] text-slate-500">
      {home && label && current !== home ? <><Link href={home} className="hover:text-navy">{area}</Link> / <span>{label}</span></> : <span>{area}{label ? ` / ${label}` : ""}</span>}
    </p>
  );
}
