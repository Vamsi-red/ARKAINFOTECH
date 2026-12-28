import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireFinance } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { PAY_METHODS, accountsSettings } from "@/lib/accounts";
import { getContent } from "@/lib/content";
import { STATES, invoiceNo, type InvoiceItem } from "@/lib/invoices";
import { cancelInvoice, markInvoicePaid, undoInvoicePaid } from "@/app/actions/accounts";
import { niceDay } from "@/lib/hr";
import { Flash } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import PrintButton from "@/app/(app)/receipt/[id]/PrintButton";

export const metadata: Metadata = { title: "Invoice", robots: { index: false } };
const rupees = (n: number) => "₹" + (n / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 });

// A printable tax invoice (Accounts only), with Mark paid / Cancel below it (not printed).
export default async function Invoice({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireFinance();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = createAdminClient(); // role checked above
  const [{ data: i }, { brand, contact }, acc] = await Promise.all([db.from("invoices").select("*").eq("id", id).maybeSingle(), getContent(), accountsSettings()]);
  if (!i) notFound();
  const items = i.items as InvoiceItem[], ours = STATES[acc.gstin.slice(0, 2)] ?? "", half = i.gst_rate / 2, today = todayIST();
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 print:py-0">
      <div className="mb-4 flex items-center justify-between print:hidden"><a className="text-sm underline" href="/accounts/invoices">← Invoices</a><PrintButton /></div>
      <div className="print:hidden"><Flash ok={sp.ok} error={sp.error} /></div>
      <article className="card relative p-8 print:shadow-none print:ring-0">
        {i.status === "cancelled" ? <p className="absolute right-8 top-48 rotate-[-8deg] rounded-lg border-2 border-red-600 px-3 py-1 text-lg font-bold uppercase tracking-widest text-red-600">Cancelled</p> : null}
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-6">
          <div><img src="/assets/arka-logo.png" alt="Arka Infotech" className="h-6 w-auto" /><p className="mt-2 text-sm font-semibold">{brand.legal_name}</p>
            <p className="text-xs text-slate-500">{contact.email} · {contact.phone} · {contact.location}</p>{acc.gstin ? <p className="text-xs font-semibold text-slate-600">GSTIN {acc.gstin}{ours ? ` · ${ours}` : ""}</p> : null}</div>
          <div className="text-right"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{i.gst_rate ? "Tax invoice" : "Invoice"}</p>
            <p className="text-lg font-bold text-navy">{invoiceNo(i.fy, i.number)}</p><p className="text-sm text-slate-500">{niceDay(i.invoice_date)}</p>
            {i.due_date ? <p className="text-sm text-slate-500">Due {niceDay(i.due_date)}</p> : null}</div>
        </header>
        <section className="grid gap-6 py-6 text-sm sm:grid-cols-2">
          <div><p className="label">Billed to</p><p className="font-semibold">{i.customer_name}</p>{i.customer_address ? <p>{i.customer_address}</p> : null}
            {i.customer_gstin ? <p>GSTIN {i.customer_gstin}</p> : null}{i.customer_email ? <p>{i.customer_email}</p> : null}</div>
          <div><p className="label">Place of supply</p><p>{STATES[i.customer_state]} ({i.customer_state})</p></div>
        </section>
        <div className="overflow-x-auto"><table className="table min-w-[520px]">
          <thead><tr><th>Description</th><th>SAC</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">Amount</th></tr></thead>
          <tbody>
            {items.map((it, n) => <tr key={n}><td>{it.description}</td><td>{it.sac || "-"}</td><td className="text-right">{it.qty}</td><td className="text-right">{rupees(it.rate)}</td><td className="text-right">{rupees(Math.round(it.qty * it.rate))}</td></tr>)}
            <tr><td colSpan={4} className="text-right font-semibold">Taxable value</td><td className="text-right">{rupees(i.taxable)}</td></tr>
            {i.igst ? <tr><td colSpan={4} className="text-right">IGST ({i.gst_rate}%)</td><td className="text-right">{rupees(i.igst)}</td></tr> : i.gst_rate ? <>
              <tr><td colSpan={4} className="text-right">CGST ({half}%)</td><td className="text-right">{rupees(i.cgst)}</td></tr>
              <tr><td colSpan={4} className="text-right">SGST ({half}%)</td><td className="text-right">{rupees(i.sgst)}</td></tr></> : null}
            <tr><td colSpan={4} className="text-right font-bold">Total</td><td className="text-right text-lg font-bold text-navy">{rupees(i.total)}</td></tr>
          </tbody>
        </table></div>
        {i.notes ? <p className="mt-4 whitespace-pre-line text-sm">{i.notes}</p> : null}
        {i.status === "paid" ? <p className="mt-6 inline-block rounded-lg border-2 border-emerald-600 px-3 py-1 text-sm font-bold uppercase tracking-widest text-emerald-700">Paid {niceDay(i.paid_on!)}</p> : null}
        <p className="mt-6 text-xs text-slate-500">This is a computer-generated invoice from {brand.legal_name} and needs no signature. For questions, contact {contact.email}.</p>
      </article>
      <div className="mt-6 print:hidden">
        {i.status === "issued" ? <div className="grid gap-4 sm:grid-cols-2">
          <form action={markInvoicePaid} className="card space-y-2 text-sm"><input type="hidden" name="id" value={i.id} /><h2 className="font-bold text-navy">Mark as paid</h2>
            <div className="grid grid-cols-2 gap-2"><input className="input" type="date" name="paid_on" defaultValue={today} min={i.invoice_date} max={today} required aria-label="Paid on" />
              <select className="input" name="paid_via" defaultValue="bank" aria-label="Paid by">{Object.entries(PAY_METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <input className="input" name="reference" maxLength={120} placeholder="UTR or cheque no. (optional)" aria-label="Reference" /><button className="btn">Paid</button></form>
          <form action={cancelInvoice} className="card space-y-2 text-sm"><input type="hidden" name="id" value={i.id} /><h2 className="font-bold text-navy">Cancel it</h2>
            <input className="input" name="reason" maxLength={300} required placeholder="Why (e.g. wrong amount, made again as …)" aria-label="Why it's cancelled" />
            <Confirm message="Cancel this invoice? Its number stays used." className="btn-ghost">Cancel invoice</Confirm><p className="muted text-xs">Invoices can&apos;t be edited: cancel and make a new one.</p></form>
        </div> : i.status === "paid" ? <form action={undoInvoicePaid} className="text-sm"><input type="hidden" name="id" value={i.id} />
          <span className="muted">Paid {niceDay(i.paid_on!)} by {PAY_METHODS[i.paid_via as keyof typeof PAY_METHODS]}{i.reference ? ` · ${i.reference}` : ""}. </span>
          <Confirm message="Mark it as not paid?" className="text-red-600 underline">Not paid after all</Confirm></form>
          : <p className="muted text-sm">Cancelled: {i.cancel_reason}</p>}
      </div>
    </div>
  );
}
