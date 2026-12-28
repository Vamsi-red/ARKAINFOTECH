import type { Metadata } from "next";
import { requireFinance } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { accountsSettings } from "@/lib/accounts";
import { GST_RATES, INVOICE_STATUS, STATES, invoiceNo } from "@/lib/invoices";
import { createInvoice } from "@/app/actions/accounts";
import { niceDay } from "@/lib/hr";
import { Flash, PageTitle, Stat, paise } from "@/components/app/ui";

export const metadata: Metadata = { title: "Invoices" };
const TABS = [["", "All"], ["issued", "Not paid"], ["paid", "Paid"], ["cancelled", "Cancelled"]] as const;

// Tax invoices to customers who aren't students: companies and colleges (corporate training, workshops, placement fees).
// Student fees get their invoice on the payment receipt.
export default async function Invoices({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; tab?: string; new?: string }> }) {
  await requireFinance();
  const sp = await searchParams, tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "", today = todayIST();
  const db = createAdminClient(); // role checked above
  const [{ data }, acc] = await Promise.all([db.from("invoices").select("id, fy, number, customer_name, customer_state, invoice_date, due_date, total, status, paid_on").order("invoice_date", { ascending: false }).order("number", { ascending: false }).limit(500), accountsSettings()]);
  const all = data ?? [], list = tab ? all.filter((i) => i.status === tab) : all;
  const open = all.filter((i) => i.status === "issued"), late = open.filter((i) => i.due_date && i.due_date < today);
  const ours = acc.gstin.slice(0, 2);
  return (
    <>
      <PageTitle title="Invoices" sub="Tax invoices to companies and colleges (corporate training, workshops, placement fees). Student fees get their invoice on the payment receipt." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Not paid yet" value={paise(open.reduce((a, i) => a + i.total, 0))} hint={`${open.length} invoice${open.length === 1 ? "" : "s"}`} />
        <Stat label="Past the due date" value={paise(late.reduce((a, i) => a + i.total, 0))} hint={`${late.length} invoice${late.length === 1 ? "" : "s"}`} />
        <Stat label="Paid this month" value={paise(all.filter((i) => i.status === "paid" && i.paid_on?.startsWith(today.slice(0, 7))).reduce((a, i) => a + i.total, 0))} hint="counts in Accounts as money in" />
      </div>
      <details id="new" className="card mb-6 scroll-mt-6" open={!!sp.new}><summary className="cursor-pointer font-bold text-navy">New invoice</summary>
        {!ours ? <p className="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">No GSTIN is set on the Accounts dashboard, so invoices go out without GST. Add it there first if you&apos;re registered.</p> : null}
        <form action={createInvoice} className="mt-3 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="label">Customer</span><input className="input" name="customer_name" required maxLength={160} placeholder="Company or college name" /></label>
            <label className="block"><span className="label">Their GSTIN (optional)</span><input className="input uppercase" name="customer_gstin" maxLength={15} placeholder="36ABCDE1234F1Z5" /></label>
            <label className="block sm:col-span-2"><span className="label">Billing address</span><input className="input" name="customer_address" maxLength={400} placeholder="Street, city, PIN" /></label>
            <label className="block"><span className="label">State (place of supply)</span><select className="input" name="customer_state" defaultValue={ours || "36"}>{Object.entries(STATES).sort((a, b) => a[1].localeCompare(b[1])).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              <span className="muted text-xs">Taken from the GSTIN when there is one. {ours ? `${STATES[ours]}: CGST + SGST; elsewhere: IGST.` : ""}</span></label>
            <label className="block"><span className="label">Their email (optional)</span><input className="input" type="email" name="customer_email" maxLength={200} /></label>
            <label className="block"><span className="label">Invoice date</span><input className="input" type="date" name="invoice_date" defaultValue={today} max={today} required /></label>
            <label className="block"><span className="label">Due date (optional)</span><input className="input" type="date" name="due_date" /></label>
            {ours ? <label className="block"><span className="label">GST rate</span><select className="input" name="gst_rate" defaultValue="18">{GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}</select></label> : null}
          </div>
          <div className="overflow-x-auto"><table className="table min-w-[560px]"><thead><tr><th>What for</th><th className="w-28">SAC</th><th className="w-20">Qty</th><th className="w-36">Rate (₹, before GST)</th></tr></thead>
            <tbody>{[1, 2, 3, 4, 5, 6].map((n) => <tr key={n}>
              <td><input className="input !h-9" name={`item_${n}`} maxLength={300} required={n === 1} placeholder={n === 1 ? "e.g. DevOps corporate training, 5 days" : ""} aria-label={`Line ${n}: what for`} /></td>
              <td><input className="input !h-9" name={`sac_${n}`} inputMode="numeric" maxLength={8} defaultValue={n === 1 ? acc.sac : ""} aria-label={`Line ${n}: SAC`} /></td>
              <td><input className="input !h-9" name={`qty_${n}`} inputMode="decimal" placeholder="1" aria-label={`Line ${n}: quantity`} /></td>
              <td><input className="input !h-9" name={`rate_${n}`} inputMode="decimal" required={n === 1} aria-label={`Line ${n}: rate`} /></td></tr>)}</tbody></table></div>
          <label className="block"><span className="label">Note on the invoice (optional)</span><textarea className="input min-h-16" name="notes" maxLength={1000} placeholder="Bank details, PO number, payment terms" /></label>
          <button className="btn">Make the invoice</button>
          <p className="muted text-xs">Numbered ARKA/YY-YY/0001 from 1 in each financial year. A made invoice can&apos;t be edited: cancel it (the number stays used) and make a new one.</p>
        </form>
      </details>
      <nav className="mb-4 flex flex-wrap gap-2 text-sm">{TABS.map(([k, l]) => <a key={k} href={k ? `?tab=${k}` : "?"} className={`rounded-full px-3 py-1.5 font-semibold ${k === tab ? "bg-brand text-white" : "bg-white text-navy ring-1 ring-line"}`}>{l} ({k ? all.filter((i) => i.status === k).length : all.length})</a>)}</nav>
      <section className="card overflow-x-auto p-0">
        {list.length ? <table className="table"><thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th className="text-right">Total</th><th>Status</th></tr></thead>
          <tbody>{list.map((i) => { const s = INVOICE_STATUS[i.status]; const due = i.status === "issued" && i.due_date; return (
            <tr key={i.id}><td><a className="font-semibold text-navy underline" href={`/invoice/${i.id}`}>{invoiceNo(i.fy, i.number)}</a></td><td>{niceDay(i.invoice_date)}</td>
              <td>{i.customer_name}<p className="muted text-xs">{STATES[i.customer_state]}</p></td><td className="text-right font-semibold">{paise(i.total)}</td>
              <td><span className={`pill ${s[1]}`}>{s[0]}</span>{due ? <p className={`text-xs ${i.due_date! < today ? "font-semibold text-red-600" : "muted"}`}>due {niceDay(i.due_date!)}</p> : i.paid_on ? <p className="muted text-xs">{niceDay(i.paid_on)}</p> : null}</td></tr>); })}</tbody></table>
          : <p className="muted p-5 text-center">{all.length ? "Nothing here." : "No invoices yet."}</p>}
      </section>
    </>
  );
}
