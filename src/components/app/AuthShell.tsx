import type { ReactNode } from "react";

export default function AuthShell({ title, sub, children, foot }: { title: string; sub?: string; children: ReactNode; foot?: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-navy lg:block">
        <img src="https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=1400&q=80" alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />
        <div className="absolute inset-0 bg-gradient-to-br from-navy via-navy/70 to-brand/40" />
        <div className="relative flex h-full flex-col justify-end p-12 text-white">
          <p className="text-4xl font-extrabold tracking-tight">Learn. Grow. Shine.</p>
          <p className="mt-3 max-w-md text-white/80">Industry-oriented Data Science &amp; DevOps training, live projects, and internships to make you job-ready.</p>
        </div>
      </div>
      <div className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <a href="/" className="mb-10 flex items-center gap-2" aria-label="Arka Infotech home">
            <img src="/assets/arka-logo.png" alt="ARKA" className="h-7 w-auto" /><span className="font-bold text-navy">Infotech</span></a>
          <h1 className="h1">{title}</h1>
          {sub ? <p className="muted mt-2 mb-8">{sub}</p> : <div className="mb-8" />}
          {children}
          {foot ? <div className="mt-6 text-sm text-slate-600">{foot}</div> : null}
        </div>
      </div>
    </div>
  );
}
