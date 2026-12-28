import { Suspense, type ReactNode } from "react";
import NavLinks, { Crumb, type Nav } from "./NavLinks";
import Bell from "./Bell";
import Areas from "./Areas";

const initials = (name: string) => (name.includes("@") ? name[0] : name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("")).toUpperCase() || "?";

// Shared frame for the student portal and the staff portals: sidebar (logo, grouped menu), top bar (search, bell, account menu).
// Phones: top bar, then search and the menu as one scrolling row, then the page.
// `bell`: where the notifications bell links. `theme`: dark or auto (follow the device) for the student portal (dark.css).
export default function Shell({ area, nav, name, children, search, bell, theme }: { area: string; nav: Nav; name: string; children: ReactNode; search?: string; bell?: string; theme?: "dark" | "auto" }) {
  const find = (cls: string) => search ? <form action={search} role="search" className={cls}><input className="input !h-10 !bg-slate-50 text-sm" name="q" placeholder="Search…" aria-label="Search everything" /></form> : null;
  return (
    <div className={`min-h-screen lg:grid lg:grid-cols-[264px_1fr] lg:grid-rows-[64px_1fr] ${theme ? `theme-${theme} bg-mist text-ink` : ""}`}>
      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-white px-4 sm:px-8 lg:col-start-2 lg:row-start-1">
        <a href="/" className="shrink-0 lg:hidden" aria-label="Arka Infotech website"><img src="/assets/arka-logo.png" alt="Arka Infotech" className="h-3.5 w-auto" /></a>
        {find("hidden max-w-xl flex-1 lg:block") ?? <div className="hidden flex-1 lg:block" />}
        <div className="ml-auto flex items-center gap-2 sm:gap-4">
          {bell ? <Suspense><Bell href={bell} /></Suspense> : null}
          <button type="button" popoverTarget="account" className="flex items-center gap-2.5 rounded-full py-1 pr-1 pl-1 hover:bg-slate-50 sm:pr-3" aria-label="Account menu">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-sm font-semibold text-brand-600">{initials(name)}</span>
            <span className="hidden max-w-44 truncate text-sm font-semibold text-slate-800 sm:block" data-clarity-mask="true">{name}</span></button>
          <div id="account" popover="auto" className="acct-menu w-60 rounded-xl bg-white p-2 text-sm text-ink shadow-lg ring-1 ring-line">
            <p className="truncate px-3 pt-2 font-semibold" data-clarity-mask="true">{name}</p><p className="px-3 pb-2 text-xs text-slate-500">{area}</p>
            <a className="block rounded-lg px-3 py-2 hover:bg-slate-50" href="/">Website</a>
            <form action="/auth/signout" method="post"><button className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-50" data-track="logout">Sign out</button></form>
          </div>
        </div>
      </header>
      <aside className="border-b border-line bg-white lg:sticky lg:top-0 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:flex lg:h-screen lg:flex-col lg:self-start lg:border-r lg:border-b-0">
        <a href="/" className="hidden h-16 shrink-0 flex-col justify-center gap-1 border-b border-line px-5 lg:flex" aria-label="Arka Infotech website">
          <img src="/assets/arka-logo.png" alt="Arka Infotech" className="h-[18px] w-fit" /><span className="text-xs text-slate-500">{area}</span></a>
        {find("px-4 pt-3 lg:hidden")}
        <div className="lg:pt-3"><Suspense><Areas /></Suspense></div>
        <div className="pt-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pt-0 lg:pb-4"><NavLinks nav={nav} /></div>
      </aside>
      <main className="min-w-0 px-4 py-6 sm:px-8 sm:py-7 lg:col-start-2 lg:row-start-2" data-clarity-mask="true"><Crumb area={area} nav={nav} />{children}</main>
    </div>
  );
}
