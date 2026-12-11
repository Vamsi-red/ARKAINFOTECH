import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageTitle, Stat, Status, paise, when } from "@/components/app/ui";

export const metadata: Metadata = { title: "Payments" };
const STATUSES = ["created", "paid", "failed", "refunded"] as const;
type S = (typeof STATUSES)[number];

export default async function AdminPayments({ searchParams }: { searchParams: Promise<{ status?: string; from?: string; to?: string; q?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const sb = await createClient();
  let q = sb.from("payments").select("*, courses(title), profiles!payments_student_id_fkey(full_name, email, phone), coupons(code), batches(name)").order("created_at", { ascending: false }).limit(1000);
  if (sp.status && STATUSES.includes(sp.status as S)) q = q.eq("status", sp.status as S);
  if (sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from)) q = q.gte("created_at", `${sp.from}T00:00:00+05:30`);
  if (sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to)) q = q.lte("created_at", `${sp.to}T23:59:59+05:30`);
  const term = (sp.q ?? "").replace(/[%,()*\\]/g, " ").trim().slice(0, 80);
  if (term) q = q.or(`razorpay_order_id.ilike.%${term}%,razorpay_payment_id.ilike.%${term}%`);
  const { data } = await q;
  const rows = data ?? [];
  const paid = rows.filter((p) => p.status === "paid");
  const qs = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]).toString();
  return (
    <>
      <PageTitle title="Payments" sub="Every Razorpay order and its result."><a className="btn-ghost" href={`/admin/payments/export${qs ? `?${qs}` : ""}`}>Export CSV</a></PageTitle>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Collected (filtered)" value={paise(paid.reduce((a, p) => a + p.amount, 0))} hint={`${paid.length} successful payments`} />
        <Stat label="Failed" value={rows.filter((p) => p.status === "failed").length} />
        <Stat label="Pending / abandoned" value={rows.filter((p) => p.status === "created").length} hint="Checkout opened, not completed" />
      </div>
      <form className="card mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]" method="get">
        <input className="input" name="q" defaultValue={sp.q} placeholder="Razorpay order or payment ID" aria-label="Search" />
        <select className="input" name="status" defaultValue={sp.status ?? ""} aria-label="Status"><option value="">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{s === "created" ? "pending" : s}</option>)}</select>
        <input className="input" type="date" name="from" defaultValue={sp.from} aria-label="From" /><input className="input" type="date" name="to" defaultValue={sp.to} aria-label="To" />
        <button className="btn">Filter</button>
      </form>
      <div className="card overflow-x-auto p-0"><table className="table">
        <thead><tr><th>Date</th><th>Student</th><th>Course</th><th>Amount</th><th>Status</th><th>Method</th><th>Razorpay IDs</th></tr></thead>
        <tbody>{rows.map((p) => (
          <tr key={p.id}><td className="whitespace-nowrap">{when(p.created_at)}</td>
            <td><a className="font-medium underline-offset-4 hover:underline" href={`/admin/students/${p.student_id}`}>{p.profiles?.full_name || p.profiles?.email}</a><p className="muted">{p.profiles?.phone}</p></td>
            <td>{p.courses?.title}{p.batches ? <p className="muted">{p.batches.name}</p> : null}</td><td>{paise(p.amount)}{p.coupons ? <p className="text-xs text-emerald-700">{p.coupons.code} · −{paise((p.list_amount ?? p.amount) - p.amount)}</p> : null}</td><td><Status s={p.status} />{p.error_description ? <p className="mt-1 max-w-48 text-xs text-red-700">{p.error_description}</p> : null}</td>
            <td>{p.provider === "manual" ? `Manual · ${p.method ?? ""}` : p.method ?? "—"}</td><td className="font-mono text-xs">{p.provider === "manual" ? <p>{p.reference ?? "—"}</p> : <><p>{p.razorpay_order_id}</p><p className="text-slate-500">{p.razorpay_payment_id}</p></>}{p.receipt_no ? <a className="mt-1 block font-sans text-brand-600 underline" href={`/receipt/${p.id}`} target="_blank" rel="noopener">ARKA-{p.receipt_no}</a> : null}</td></tr>
        ))}</tbody></table>
        {!rows.length ? <p className="muted p-6 text-center">No payments match.</p> : null}</div>
    </>
  );
}
