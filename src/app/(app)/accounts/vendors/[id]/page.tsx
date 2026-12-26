import type { Metadata } from "next";
import { againUrl, logView, maskBank, signedInRecently } from "@/lib/sensitive";
import { notFound, redirect } from "next/navigation";
import { requireFinance } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { EXPENSE_CATEGORIES, EXPENSE_STATUS, PAY_METHODS } from "@/lib/accounts";
import { fyOf } from "@/lib/periods";
import { saveExpense } from "@/app/actions/accounts";
import { setVendorActive } from "@/app/actions/books";
import VendorForm from "@/app/(app)/_content/VendorForm";
import Uploader from "@/components/app/Uploader";
import { Flash, PageTitle, Stat, Status, paise } from "@/components/app/ui";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Vendor" };

// One vendor: details, what we paid them and still owe, and recording a bill or a payment to them.
export default async function Vendor({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; bank?: string }> }) {
  await requireFinance();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = createAdminClient(); // role checked above
  const [{ data: v }, { data: exps }] = await Promise.all([
    db.from("vendors").select("*").eq("id", id).maybeSingle(),
    db.from("expenses").select("*").eq("vendor_id", id).order("spent_on", { ascending: false }).limit(300),
  ]);
  if (!v) notFound();
  const here = `/accounts/vendors/${id}?bank=1#bank`, bank = !!v.pay_to && sp.bank === "1";
  if (bank && !(await signedInRecently())) redirect(againUrl(here));
  if (bank) await logView("vendor_bank", null, v.name);
  const today = todayIST(), fy = fyOf(today), rows = exps ?? [];
  const bills = [...new Set(rows.map((e) => e.bill_path).filter((x): x is string => !!x))];
  const signed = bills.length ? (await db.storage.from("accounts-files").createSignedUrls(bills, 3600)).data ?? [] : [];
  const sum = (r: typeof rows) => r.reduce((a, e) => a + e.amount, 0);
  const paidFy = rows.filter((e) => e.status === "paid" && (e.paid_on ?? "") >= `${fy}-04-01`), due = rows.filter((e) => e.status === "approved");
  const newId = crypto.randomUUID();
  return (
    <>
      <p className="mb-2 text-sm"><a className="font-semibold text-brand-600 underline" href="/accounts/vendors">← Vendors</a></p>
      <PageTitle title={v.name} sub={[v.kind, v.gstin ? `GSTIN ${v.gstin}` : null, v.phone, v.email].filter(Boolean).join(" · ") || "Vendor"} />
      <Flash ok={sp.ok} error={sp.error} />
      {!v.active ? <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">Inactive: hidden from the vendor lists. Payments are kept.</p> : null}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Paid this year" value={paise(sum(paidFy))} hint={`${paidFy.length} payment${paidFy.length === 1 ? "" : "s"} · FY ${fy}–${String(fy + 1).slice(2)}`} />
        <Stat label="To pay" value={paise(sum(due))} hint={due.length ? "Mark them paid on Expenses → To pay" : "nothing open"} />
        <Stat label="Paid in all" value={paise(sum(rows.filter((e) => e.status === "paid")))} />
      </div>
      {v.pay_to || v.notes ? <section className="card mb-6 text-sm">{v.pay_to ? <p id="bank" className="scroll-mt-6"><b className="text-navy">Pay to:</b> {bank ? v.pay_to : maskBank(v.pay_to)}{bank || maskBank(v.pay_to) === v.pay_to ? null : <> · <a className="text-brand-600 underline" href={here}>Show in full</a></>}</p> : null}{v.notes ? <p className="mt-1 whitespace-pre-line text-slate-600">{v.notes}</p> : null}</section> : null}
      <details className="card mb-6" open={!rows.length}><summary className="cursor-pointer font-bold text-navy">Record a bill or a payment</summary>
        <form action={saveExpense} className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <input type="hidden" name="id" value={newId} /><input type="hidden" name="vendor_id" value={v.id} /><input type="hidden" name="back" value={`/accounts/vendors/${v.id}`} />
          <label className="block"><span className="label">Date</span><input className="input" type="date" name="spent_on" defaultValue={today} max={today} required /></label>
          <label className="block"><span className="label">Category</span><select className="input" name="category" required defaultValue="">
            <option value="" disabled>Pick one</option>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="block"><span className="label">What for</span><input className="input" name="description" required maxLength={300} placeholder="e.g. Brochure printing, invoice 112" /></label>
          <label className="block"><span className="label">Amount (₹, incl. GST)</span><input className="input" name="amount" inputMode="decimal" required placeholder="0" /></label>
          <label className="block"><span className="label">GST in it (₹, optional)</span><input className="input" name="gst" inputMode="decimal" placeholder="0" /></label>
          <label className="block"><span className="label">Status</span><select className="input" name="status" defaultValue="paid"><option value="paid">Paid</option><option value="approved">Not paid yet (a bill to pay)</option></select></label>
          <label className="block"><span className="label">Paid by</span><select className="input" name="paid_via" defaultValue="bank">{Object.entries(PAY_METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="block"><span className="label">Reference (optional)</span><input className="input" name="reference" maxLength={120} placeholder="UTR, cheque or invoice no." /></label>
          <Uploader bucket="accounts-files" folder={`expenses/${newId}`} name="bill_path" accept="image/*,application/pdf" label="Bill or invoice (optional)" />
          <div className="flex items-end"><button className="btn">Save</button></div>
        </form>
      </details>
      <section className="card mb-6 overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">Bills and payments</h2>
        {rows.length ? <table className="table mt-2"><thead><tr><th>Date</th><th>What</th><th>Amount</th><th>Status</th><th>Bill</th></tr></thead>
          <tbody>{rows.map((e) => { const u = e.bill_path ? signed.find((s) => s.path === e.bill_path)?.signedUrl : null; return <tr key={e.id}><td className="whitespace-nowrap">{dayLabel(e.spent_on)}</td>
            <td><p className="font-semibold">{e.description}</p><p className="muted text-xs">{e.category}</p></td><td>{paise(e.amount)}{e.gst_amount ? <p className="muted text-xs">incl. GST {paise(e.gst_amount)}</p> : null}</td>
            <td><Status s={EXPENSE_STATUS[e.status]?.[1] ?? e.status} label={EXPENSE_STATUS[e.status]?.[0]} />{e.status === "paid" ? <p className="muted mt-1 text-xs">{PAY_METHODS[e.paid_via as keyof typeof PAY_METHODS] ?? ""} · {e.paid_on ? dayLabel(e.paid_on) : ""}{e.reference ? ` · ${e.reference}` : ""}</p> : null}</td>
            <td>{u ? <a className="text-brand-600 underline" href={u} target="_blank" rel="noopener">Bill</a> : null}</td></tr>; })}</tbody></table>
          : <p className="muted p-5">Nothing recorded for {v.name} yet.</p>}
      </section>
      <details className="card mb-6"><summary className="cursor-pointer font-bold text-navy">Change the details</summary><VendorForm v={v} bank={bank || !v.pay_to || maskBank(v.pay_to) === v.pay_to} />
        <form action={setVendorActive} className="mt-4 border-t border-line pt-3"><input type="hidden" name="id" value={v.id} /><input type="hidden" name="active" value={v.active ? "0" : "1"} />
          <button className="text-sm underline">{v.active ? "Mark inactive (we don't use them any more)" : "Make active again"}</button></form>
      </details>
    </>
  );
}
