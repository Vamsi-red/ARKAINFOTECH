import { Suspense, type ReactNode } from "react";
import NavLinks, { type Nav } from "./NavLinks";
import Bell from "./Bell";
import Areas from "./Areas";

// Shared frame for the student portal and the admin dashboard.
// `bell`: where the notifications bell links. `theme`: dark or auto (follow the device) for the student portal (dark.css).
export default function Shell({ area, nav, name, children, search, bell, theme }: { area: string; nav: Nav; name: string; children: ReactNode; search?: string; bell?: string; theme?: "dark" | "auto" }) {
  return (
    <div className={`min-h-screen lg:grid lg:grid-cols-[250px_1fr] ${theme ? `theme-${theme} bg-mist text-ink` : ""}`}>
      <aside className="border-b border-line bg-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <a href="/" className="flex min-w-0 items-center gap-2 lg:flex-col lg:items-start lg:gap-1.5" aria-label="Arka Infotech website">
            <img src="/assets/arka-logo.png" alt="Arka Infotech" className="h-4 w-auto lg:h-5" /><span className="text-sm font-bold text-navy">{area}</span></a>
          <div className="flex items-center gap-3">{bell ? <Suspense><Bell href={bell} /></Suspense> : null}
            <form action="/auth/signout" method="post" className="lg:hidden"><button className="whitespace-nowrap text-sm font-semibold text-slate-500" data-track="logout">Sign out</button></form></div>
        </div>
        {search ? <form action={search} role="search" className="px-4 pb-3"><input className="input !h-10 text-sm" name="q" placeholder="Search…" aria-label="Search everything" /></form> : null}
        <Suspense><Areas /></Suspense>
        <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pb-3"><NavLinks nav={nav} /></div>
        <div className="hidden shrink-0 border-t border-line px-5 py-4 lg:block">
          <p className="truncate text-sm font-semibold" data-clarity-mask="true">{name}</p>
          <div className="mt-2 flex gap-3 text-sm"><a className="text-slate-500 hover:text-navy" href="/">Website</a>
            <form action="/auth/signout" method="post"><button className="text-slate-500 hover:text-navy" data-track="logout">Sign out</button></form></div>
        </div>
      </aside>
      <main className="min-w-0 px-4 py-6 sm:px-8 sm:py-10" data-clarity-mask="true">{children}</main>
    </div>
  );
}
