import type { ReactNode } from "react";
import NavLinks from "./NavLinks";

// Shared frame for the student portal and the admin dashboard.
export default function Shell({ area, nav, name, children }: { area: string; nav: [string, string][]; name: string; children: ReactNode }) {
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[250px_1fr]">
      <aside className="border-b border-line bg-white lg:sticky lg:top-0 lg:h-screen lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-3 px-5 py-4 lg:block">
          <a href="/" className="flex items-center gap-2" aria-label="Arka Infotech website">
            <img src="/assets/arka-logo.png" alt="ARKA" className="h-6 w-auto" /><span className="text-sm font-bold text-navy">{area}</span></a>
          <form action="/auth/signout" method="post" className="lg:hidden"><button className="text-sm font-semibold text-slate-500">Sign out</button></form>
        </div>
        <NavLinks nav={nav} />
        <div className="hidden border-t border-line px-5 py-4 lg:absolute lg:bottom-0 lg:block lg:w-full">
          <p className="truncate text-sm font-semibold">{name}</p>
          <div className="mt-2 flex gap-3 text-sm"><a className="text-slate-500 hover:text-navy" href="/">Website</a>
            <form action="/auth/signout" method="post"><button className="text-slate-500 hover:text-navy">Sign out</button></form></div>
        </div>
      </aside>
      <main className="min-w-0 px-4 py-6 sm:px-8 sm:py-10">{children}</main>
    </div>
  );
}
