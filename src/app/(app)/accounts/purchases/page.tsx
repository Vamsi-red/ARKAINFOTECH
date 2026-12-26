import type { Metadata } from "next";
import { requireFinance } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { EXPENSE_CATEGORIES, PAY_METHODS } from "@/lib/accounts";
import { buyPurchase } from "@/app/actions/operations";
import { niceDay } from "@/lib/hr";
import Uploader from "@/components/app/Uploader";
import { Flash, PageTitle, paise, when } from "@/components/app/ui";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Purchases" };

// Purchases Operations approved: buy them and record what was paid (one expense each, with the bill).
export default async function AccountsPurchases({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireFinance();
  const sp = await searchParams, today = todayIST(), db = createAdminClient(); // role checked above
  const [{ data: buys }, { data: vendors }] = await Promise.all([
    db.from("purchase_requests").select("*, expenses(amount, paid_on)").or("and(status.eq.approved,expense_id.is.null),expense_id.not.is.null").order("decided_at", { ascending: true }).limit(300),
    db.from("vendors").select("id, name").eq("active", true).order("name"),
  ]);
  const toBuy = (buys ?? []).filter((p) => !p.expense_id), bought = (buys ?? []).filter((p) => p.expense_id).reverse().slice(0, 50);
  const ids = [...new Set((buys ?? []).flatMap((p) => [p.requested_by, p.decided_by]).filter((x): x is string => !!x))];
  const { data: people } = ids.length ? await db.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  const nm = (id: string | null) => { const p = (people ?? []).find((x) => x.id === id); return p?.full_name || p?.email || "-"; };
  return (
    <>
      <PageTitle title="Purchases" sub="Approved by Operations, waiting to be bought. Record each one when it's paid: it becomes an expense and the person who asked is told." />
      <Flash ok={sp.ok} error={sp.error} />
      <h2 className="mb-3 font-bold text-navy">To buy ({toBuy.length})</h2>
      {toBuy.length ? <div className="mb-8 space-y-3">{toBuy.map((p) => { const exp = crypto.randomUUID(); return (
        <section key={p.id} className="card text-sm">
          <p className="font-bold text-navy">{p.quantity} × {p.item} <span className="font-normal text-slate-500">· about {paise(p.estimate)}</span></p>
          <p className="muted">Asked by {nm(p.requested_by)} · approved by {nm(p.decided_by)}{p.decided_at ? ` ${when(p.decided_at)}` : ""}{p.needed_by ? ` · needed by ${niceDay(p.needed_by)}` : ""}</p>
          {p.details ? <p className="mt-1 whitespace-pre-line text-slate-700">{p.details}</p> : null}
          <details className="mt-3 border-t border-line pt-3"><summary className="cursor-pointer font-semibold text-brand-600">Record the purchase</summary>
            <form action={buyPurchase} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="expense_id" value={exp} />
              <label className="block"><span className="label">Paid (₹, incl. GST)</span><input className="input" name="amount" inputMode="decimal" required defaultValue={p.estimate / 100} /></label>
              <label className="block"><span className="label">Category</span><select className="input" name="category" required defaultValue="">{[<option key="" value="" disabled>Pick one</option>, ...EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)]}</select></label>
              <label className="block"><span className="label">Paid on</span><input className="input" type="date" name="paid_on" defaultValue={today} max={today} required /></label>
              <label className="block"><span className="label">Paid by</span><select className="input" name="paid_via" defaultValue="upi">{Object.entries(PAY_METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              {vendors?.length ? <label className="block"><span className="label">Vendor (optional)</span><select className="input" name="vendor_id" defaultValue=""><option value="">Not a saved vendor</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label> : null}
              <label className="block"><span className="label">{vendors?.length ? "Or paid to" : "Paid to (optional)"}</span><input className="input" name="payee" maxLength={120} placeholder="Shop or seller" /></label>
              <label className="block"><span className="label">Reference (optional)</span><input className="input" name="reference" maxLength={120} placeholder="UTR or invoice no." /></label>
              <div className="sm:col-span-2"><Uploader bucket="accounts-files" folder={`expenses/${exp}`} name="bill_path" accept="image/*,application/pdf" label="Bill (optional)" /></div>
              <div className="flex items-end"><button className="btn">Record as bought</button></div>
            </form></details>
        </section>); })}</div> : <p className="muted card mb-8 text-center">Nothing waiting to be bought.</p>}
      <section className="card overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">Bought recently</h2>
        {bought.length ? <table className="table mt-2"><thead><tr><th>Paid on</th><th>What</th><th>Asked by</th><th>Rough cost</th><th>Paid</th></tr></thead>
          <tbody>{bought.map((p) => <tr key={p.id}><td>{p.expenses?.paid_on ? dayLabel(p.expenses?.paid_on) : "-"}</td><td>{p.quantity} × {p.item}</td><td>{nm(p.requested_by)}</td><td>{paise(p.estimate)}</td><td className="font-semibold">{p.expenses ? paise(p.expenses.amount) : "-"}</td></tr>)}</tbody></table>
          : <p className="muted p-5">Nothing bought yet.</p>}
      </section>
    </>
  );
}
