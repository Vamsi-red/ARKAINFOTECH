import { Suspense, type ReactNode } from "react";
import NavLinks, { Crumb, MenuButton, TabBar, type Nav } from "./NavLinks";
import Bell from "./Bell";
import Areas from "./Areas";

const initials = (name: string) => (name.includes("@") ? name[0] : name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("")).toUpperCase() || "?";

// Shared frame for the student portal and the staff portals, as in the portal design guide (styles: .app … in app.css):
// side menu (logo, grouped links), top bar (menu button, search, bell, account menu), then the page.
// The menu button closes the side menu to icons on wide screens and slides it in on phones.
// `bell`: where the notifications bell links. `theme`: dark or auto (follow the device) for the student portal (dark.css).
export default function Shell({ area, nav, name, children, search, bell, theme }: { area: string; nav: Nav; name: string; children: ReactNode; search?: string; bell?: string; theme?: "dark" | "auto" }) {
  return (
    <div className={`app${theme ? ` theme-${theme}` : ""}`}>
      <aside className="side">
        <a href="/" className="brand" aria-label="Arka Infotech website"><img src="/assets/arka-logo.png" alt="Arka Infotech" className="h-[18px] w-fit" /><span className="text-xs text-slate-500">{area}</span></a>
        <Suspense><Areas here={nav.find((x): x is [string, string] => typeof x !== "string")?.[0]} /></Suspense>
        <NavLinks nav={nav} />
      </aside>
      <div className="main">
        <header className="top">
          <MenuButton />
          {search ? <form action={search} role="search" className="gsearch"><input type="search" name="q" placeholder="Search…" aria-label="Search everything" /></form> : null}
          <div className="ml-auto flex items-center gap-2">
            {bell ? <Suspense><Bell href={bell} /></Suspense> : null}
            <button type="button" popoverTarget="account" className="flex items-center gap-2 rounded-md p-1 hover:bg-slate-100 sm:pr-2.5" aria-label="Account menu">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-blue-100 text-[13px] font-semibold text-brand-600">{initials(name)}</span>
              <span className="hidden max-w-44 truncate text-[13.5px] font-medium text-slate-700 sm:block" data-clarity-mask="true">{name}</span></button>
            <div id="account" popover="auto" className="acct-menu w-[280px] rounded-lg bg-white p-1.5 text-sm text-ink shadow-lg ring-1 ring-line">
              <p className="truncate px-3 pt-2 font-semibold" data-clarity-mask="true">{name}</p><p className="px-3 pb-2 text-xs text-slate-500">{area}</p>
              <a className="block rounded-md px-3 py-2 hover:bg-slate-100" href="/">Website</a>
              <form action="/auth/signout" method="post"><button className="w-full rounded-md px-3 py-2 text-left hover:bg-slate-100" data-track="logout">Sign out</button></form>
            </div>
          </div>
        </header>
        <main className="content" data-clarity-mask="true"><Crumb area={area} nav={nav} />{children}</main>
      </div>
      <TabBar nav={nav} />
    </div>
  );
}
