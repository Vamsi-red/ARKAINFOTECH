import type { ReactNode } from "react";

export const inr = (rupees: number) => (rupees < 0 ? "−₹" : "₹") + Math.abs(rupees).toLocaleString("en-IN");
export const paise = (p: number) => inr(Math.round(p / 100));
export const when = (d: string | null) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : "-");
export const day = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }) : "-");

const TONES: Record<string, string> = {
  paid: "bg-emerald-50 text-emerald-700", active: "bg-emerald-50 text-emerald-700", enrolled: "bg-emerald-50 text-emerald-700", published: "bg-emerald-50 text-emerald-700",
  created: "bg-amber-50 text-amber-700", new: "bg-blue-50 text-blue-700", contacted: "bg-indigo-50 text-indigo-700", interested: "bg-violet-50 text-violet-700",
  counselling: "bg-purple-50 text-purple-700", follow_up: "bg-amber-50 text-amber-800", payment_pending: "bg-orange-50 text-orange-700",
  failed: "bg-red-50 text-red-700", revoked: "bg-red-50 text-red-700", refunded: "bg-slate-100 text-slate-600", closed: "bg-slate-100 text-slate-600", draft: "bg-slate-100 text-slate-600",
};
export const Status = ({ s, label }: { s: string; label?: string }) => <span className={`pill ${TONES[s] ?? "bg-slate-100 text-slate-600"}`}>{label ?? (s === "created" ? "pending" : s)}</span>;

export const PageTitle = ({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) => (
  <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="h1">{title}</h1>{sub ? <p className="mt-0.5 text-slate-500">{sub}</p> : null}</div>
    {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
  </div>
);

export const Stat = ({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) => (
  <div className="flex min-w-0 flex-col gap-0.5 rounded-lg bg-white px-3.5 py-3 ring-1 ring-line"><p className="text-[12.5px] font-medium text-slate-500">{label}</p><p className="truncate text-lg font-semibold tracking-[-0.02em] text-slate-900 sm:text-[21px]">{value}</p>{hint ? <p className="text-xs text-slate-500">{hint}</p> : null}</div>
);

// What kind of material a course resource is, as a small label before its title.
const KINDS: Record<string, string> = { video: "Video", link: "Link", file: "File", note: "Note" };
export const KindTag = ({ kind }: { kind: string }) => <span className="mr-1.5 rounded bg-mist px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wide text-slate-500">{KINDS[kind] ?? kind}</span>;
export const Empty = ({ children }: { children: ReactNode }) => <div className="card text-center text-sm text-slate-500">{children}</div>;

export const Flash = ({ ok, error }: { ok?: string; error?: string }) =>
  ok ? <p role="status" className="toast">{ok}</p>
  : error ? <p role="alert" className="mb-4 rounded-md bg-red-50 px-3 py-2 text-[13px] text-red-700">{error}</p> : null;

// Download buttons for an export route: the CSV, and the same rows as an Excel workbook (?format=xlsx).
export function Downloads({ href, label = "CSV", className = "btn-ghost" }: { href: string; label?: string; className?: string }) {
  return <><a className={className} href={href}>{label}</a><a className={className} href={`${href}${href.includes("?") ? "&" : "?"}format=xlsx`}>Excel</a></>;
}
