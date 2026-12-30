"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { INSIDE } from "@/lib/menus";

// A plain string in `nav` is a group heading. Links before the first heading sit under "Overview" ("Menu" when the list has no headings at all).
export type Nav = ([string, string] | string)[];

// the most specific item that contains this page (so /trainer/batches/x highlights "My batches" at /trainer)
const currentOf = (nav: Nav, page: string) => {
  const path = Object.entries(INSIDE).find(([k]) => page === k || page.startsWith(k + "/"))?.[1] ?? page;
  return nav.flatMap((x) => (typeof x === "string" ? [] : [x[0]])).filter((h) => path === h || path.startsWith(h + "/")).sort((a, b) => b.length - a.length)[0];
};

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
  Setup: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2",
  Library: "M4 19V5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 1-2-2M4 19a2 2 0 0 1 2-2h13",
  Records: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
};
// Groups that share a picture.
for (const [g, same] of [["Money", "Finance"], ["Money out", "Finance"], ["Pay", "Finance"], ["Team", "People"], ["Me", "Account"]]) ICONS[g] = ICONS[same];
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

// Phones: a bottom bar with the first four pages of the menu (each role's most-used, see lib/menus) and the full menu.
const PAGE: Record<string, string> = {
  Dashboard: ICONS.Overview, "My batches": ICONS.Overview, "My Work": "M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9",
  Leads: ICONS.Students, Students: ICONS.Students, Payments: ICONS.Finance, Dues: ICONS.Finance, "Next lead": "M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  "Add lead": "M12 5v14M5 12h14", "Courses & tracks": ICONS.Learning, "My courses": ICONS.Learning, "Website content": ICONS.Website, "Live classes": "M15 10l6-4v12l-6-4M3 6h12v12H3z",
  Assignments: "M9 4h6v3H9zM7 5H5v16h14V5h-2M9 12h6M9 16h4", Attendance: "M4 5h16v16H4zM4 10h16M8 3v4M16 3v4", Leave: "M4 5h16v16H4zM4 10h16M8 3v4M16 3v4",
  Reports: ICONS.Insights, Openings: ICONS.Career, Issues: "M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0",
  Purchases: "M3 3h2l2.4 12.4a2 2 0 0 0 2 1.6h9.2a2 2 0 0 0 2-1.6L22 7H6M9 21h.01M19 21h.01", "My HR": ICONS.Account,
};
export function TabBar({ nav }: { nav: Nav }) {
  const path = usePathname(), current = currentOf(nav, path);
  const links = nav.filter((x): x is [string, string] => typeof x !== "string" && x[0] !== "/auth/signout").slice(0, 4);
  return (
    <nav className="tabbar" aria-label="Quick links">
      {links.map(([href, label]) => <Link key={href} href={href} aria-current={href === current ? "page" : undefined} className={href === current ? "on" : undefined}>
        {PAGE[label] ? <Line d={PAGE[label]} /> : <i className="my-2 size-1.5 rounded-full bg-current" aria-hidden="true" />}<span>{label}</span></Link>)}
      <button type="button" onClick={() => document.querySelector(".app")?.classList.add("open")} aria-label="Open the full menu"><Line d="M4 7h16M4 12h16M4 17h16" /><span>Menu</span></button>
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
      {home && label && current !== home ? <><Link href={home} className="hover:text-navy">{area}</Link> / {path === current ? <span>{label}</span> : <Link href={current!} className="hover:text-navy">{label}</Link>}</> : <span>{area}{label ? ` / ${label}` : ""}</span>}
    </p>
  );
}
