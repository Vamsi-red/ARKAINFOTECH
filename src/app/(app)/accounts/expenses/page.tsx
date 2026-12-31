import type { Metadata } from "next";
import { approvalLimits, overLimit } from "@/lib/rules";
import { requireFinance } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { EXPENSE_CATEGORIES, EXPENSE_STATUS, PAY_METHODS, monthLabel, nextMonthStart } from "@/lib/accounts";
import { decideExpense, deleteExpense, payExpense, saveExpense } from "@/app/actions/accounts";
import { Flash, PageTitle, Stat, Status, paise, Downloads } from "@/components/app/ui";
import Uploader from "@/components/app/Uploader";
import Confirm from "@/components/app/Confirm";
import type { Tables } from "@/lib/database.types";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Expenses" };
type Expense = Tables<"expenses">;

// Money going out: claims to approve, bills to pay, recording an expense, and one month's expenses.
export default async function Expenses({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; month?: string; category?: string }> }) {
  const { user, isAdmin } = await requireFinance();
  const sp = await searchParams;
  const db = createAdminClient(); // role checked above
  const today = todayIST(), month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month ?? "") ? sp.month! : today.slice(0, 7);
  const cat = (EXPENSE_CATEGORIES as readonly string[]).includes(sp.category ?? "") ? sp.category! : "";
  let q = db.from("expenses").select("*").gte("spent_on", `${month}-01`).lt("spent_on", nextMonthStart(month)).order("spent_on", { ascending: false }).order("created_at", { ascending: false });
  if (cat) q = q.eq("category", cat);
  const [{ data: open }, { data: list }, { data: vendors }, lim] = await Promise.all([db.from("expenses").select("*").in("status", ["submitted", "approved"]).order("spent_on"), q,
    db.from("vendors").select("id, name").eq("active", true).order("name"), approvalLimits()]);
  const all = [...(open ?? []), ...(list ?? [])];
  const ids = [...new Set(all.flatMap((e) => [e.claimed_by, e.created_by]).filter((x): x is string => !!x))];
  const bills = [...new Set(all.map((e) => e.bill_path).filter((x): x is string => !!x))];
  const [{ data: ppl }, signed] = await Promise.all([
    ids.length ? db.from("profiles").select("id, full_name, email").in("id", ids) : Promise.resolve({ data: [] }),
    bills.length ? db.storage.from("accounts-files").createSignedUrls(bills, 3600).then((r) => r.data ?? []) : Promise.resolve([]),
  ]);
  const nm = (id: string | null) => { const p = (ppl ?? []).find((x) => x.id === id); return p ? p.full_name || p.email : "-"; };
  const bill = (e: Expense) => { const u = e.bill_path ? signed.find((s) => s.path === e.bill_path)?.signedUrl : null; return u ? <a className="text-brand-600 underline" href={u} target="_blank" rel="noopener">Bill</a> : null; };
  const claims = (open ?? []).filter((e) => e.status === "submitted"), topay = (open ?? []).filter((e) => e.status === "approved");
  const rows = list ?? [], paid = rows.filter((e) => e.status === "paid");
  const sum = (r: Expense[]) => r.reduce((a, e) => a + e.amount, 0);
  const what = (e: Expense) => <><p className="font-semibold">{e.description}</p><p className="muted text-xs">{e.category}{e.vendor_id ? <> · <a className="underline" href={`/accounts/vendors/${e.vendor_id}`}>{e.payee}</a></> : e.payee ? ` · ${e.payee}` : ""}{e.claimed_by ? ` · claim by ${nm(e.claimed_by)}` : ""}</p></>;
  const amt = (e: Expense) => <><p className="font-semibold">{paise(e.amount)}</p>{e.gst_amount ? <p className="muted text-xs">incl. GST {paise(e.gst_amount)}</p> : null}</>;
  const newId = crypto.randomUUID();

  return (
    <>
      <PageTitle title="Expenses" sub="Bills, vendor and trainer payments, salaries, and claims from the team."><div className="flex flex-wrap gap-2"><a className="btn-ghost" href="/accounts/purchases">Purchases</a><a className="btn-ghost" href="/accounts/vendors">Vendors</a><Downloads href={`/accounts/export?kind=expenses&month=${month}`} label={`Export ${monthLabel(month)} (CSV)`} /></div></PageTitle>
      <Flash ok={sp.ok} error={sp.error} />

      {claims.length ? <section id="claims" className="card mb-6 scroll-mt-6 overflow-x-auto border-l-4 border-blue-400 p-0">
        <h2 className="px-5 pt-5 font-bold text-navy">Claims to approve ({claims.length})</h2>
        <p className="muted px-5 text-sm">Team members asking for money back. Approved claims move to “To pay”.</p>
        <table className="table mt-2"><thead><tr><th>Spent on</th><th>What</th><th>Amount</th><th>Bill</th><th></th></tr></thead>
          <tbody>{claims.map((e) => <tr key={e.id}><td className="whitespace-nowrap">{dayLabel(e.spent_on)}</td><td>{what(e)}</td><td>{amt(e)}</td><td>{bill(e)}</td>
            <td><div className="flex flex-wrap items-center gap-3">
              {e.claimed_by === user.id && !isAdmin ? <span className="muted text-xs">Your own claim: someone else approves it</span>
                : overLimit(lim, "expense", e.amount, isAdmin) ? <span className="pill bg-amber-50 text-amber-800">Over {paise(lim.expense)}: an admin approves</span> : <form action={decideExpense}><input type="hidden" name="id" value={e.id} /><button name="decision" value="approve" className="btn !py-2">Approve</button></form>}
              <form action={decideExpense} className="flex items-center gap-2"><input type="hidden" name="id" value={e.id} />
                <input className="input !w-44 !py-1.5 text-sm" name="note" placeholder="Reason to reject" aria-label="Reason to reject" maxLength={300} />
                <button name="decision" value="reject" className="text-sm text-red-600 underline">Reject</button></form>
            </div></td></tr>)}</tbody></table>
      </section> : null}

      {topay.length ? <section id="topay" className="card mb-6 scroll-mt-6 overflow-x-auto border-l-4 border-amber-400 p-0">
        <h2 className="px-5 pt-5 font-bold text-navy">To pay ({topay.length} · {paise(sum(topay))})</h2>
        <p className="muted px-5 text-sm">Bills not paid yet and approved claims. Mark each paid once the money is sent.</p>
        <table className="table mt-2"><thead><tr><th>Date</th><th>What</th><th>Amount</th><th>Bill</th><th>Paid</th></tr></thead>
          <tbody>{topay.map((e) => <tr key={e.id}><td className="whitespace-nowrap">{dayLabel(e.spent_on)}</td><td>{what(e)}</td><td>{amt(e)}</td><td>{bill(e)}</td>
            <td><form action={payExpense} className="flex flex-wrap items-center gap-2"><input type="hidden" name="id" value={e.id} />
              <select className="input !w-auto !py-1.5 text-sm" name="paid_via" aria-label="Paid by" defaultValue="bank">{Object.entries(PAY_METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <input className="input !w-32 !py-1.5 text-sm" name="reference" placeholder="Reference" aria-label="Reference" maxLength={120} />
              <input className="input !w-auto !py-1.5 text-sm" type="date" name="paid_on" defaultValue={today} max={today} aria-label="Paid on" />
              <button className="btn !py-2">Mark paid</button></form></td></tr>)}</tbody></table>
      </section> : null}

      <details className="card mb-6" open={!rows.length && !claims.length && !topay.length}>
        <summary className="cursor-pointer font-bold text-navy">Record an expense</summary>
        <form action={saveExpense} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <input type="hidden" name="id" value={newId} />
          <label className="block"><span className="label">Date</span><input className="input" type="date" name="spent_on" defaultValue={today} max={today} required /></label>
          <label className="block"><span className="label">Category</span><select className="input" name="category" required defaultValue="">
            <option value="" disabled>Pick one</option>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          {vendors?.length ? <label className="block"><span className="label">Vendor (optional)</span><select className="input" name="vendor_id" defaultValue=""><option value="">Not a saved vendor</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label> : null}
          <label className="block"><span className="label">Paid to (optional)</span><input className="input" name="payee" maxLength={120} placeholder={vendors?.length ? "If not a saved vendor" : "Vendor, trainer, landlord…"} /></label>
          <label className="block sm:col-span-2"><span className="label">What for</span><input className="input" name="description" required maxLength={300} placeholder="e.g. December rent, Meta ads, Ravi's batch fee" /></label>
          <label className="block"><span className="label">Amount (₹, incl. GST)</span><input className="input" name="amount" inputMode="decimal" required placeholder="0" /></label>
          <label className="block"><span className="label">GST in it (₹, optional)</span><input className="input" name="gst" inputMode="decimal" placeholder="0" /></label>
          <label className="block"><span className="label">Status</span><select className="input" name="status" defaultValue="paid"><option value="paid">Paid</option><option value="approved">Not paid yet (a bill to pay)</option></select></label>
          <label className="block"><span className="label">Paid by</span><select className="input" name="paid_via" defaultValue="bank">{Object.entries(PAY_METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="block"><span className="label">Reference (optional)</span><input className="input" name="reference" maxLength={120} placeholder="UTR, cheque or invoice no." /></label>
          <Uploader bucket="accounts-files" folder={`expenses/${newId}`} name="bill_path" accept="image/*,application/pdf" label="Bill or invoice (optional)" />
          <div className="flex items-end"><button className="btn">Save expense</button></div>
        </form>
      </details>

      <form className="card mb-6 flex flex-wrap items-end gap-3" method="get">
        <label className="block"><span className="label">Month</span><input className="input" type="month" name="month" defaultValue={month} /></label>
        <label className="block"><span className="label">Category</span><select className="input" name="category" defaultValue={cat}><option value="">All</option>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <button className="btn-ghost">Show</button>
      </form>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label={`Paid · ${monthLabel(month)}`} value={paise(sum(paid))} hint={`${paid.length} expense${paid.length === 1 ? "" : "s"}${cat ? ` · ${cat}` : ""}`} />
        <Stat label="To pay" value={paise(sum(topay))} hint={`${topay.length} open`} />
        <Stat label="Claims waiting" value={claims.length} />
      </div>
      <div className="card overflow-x-auto p-0"><table className="table">
        <thead><tr><th>Date</th><th>What</th><th>Amount</th><th>Status</th><th>Bill</th><th></th></tr></thead>
        <tbody>{rows.map((e) => <tr key={e.id}><td className="whitespace-nowrap">{dayLabel(e.spent_on)}</td><td>{what(e)}</td><td>{amt(e)}</td>
          <td><Status s={EXPENSE_STATUS[e.status]?.[1] ?? e.status} label={EXPENSE_STATUS[e.status]?.[0]} />
            {e.status === "paid" ? <p className="muted mt-1 text-xs">{PAY_METHODS[e.paid_via as keyof typeof PAY_METHODS] ?? ""} · {e.paid_on ? dayLabel(e.paid_on) : ""}{e.reference ? ` · ${e.reference}` : ""}</p> : null}
            {e.status === "rejected" && e.note ? <p className="mt-1 max-w-48 text-xs text-red-700">{e.note}</p> : null}</td>
          <td>{bill(e)}</td>
          <td>{e.claimed_by ? null : <form action={deleteExpense}><input type="hidden" name="id" value={e.id} /><Confirm message={`Delete “${e.description}” (${paise(e.amount)})?`} className="text-xs text-red-600 underline">Delete</Confirm></form>}</td></tr>)}</tbody></table>
        {!rows.length ? <p className="muted p-6 text-center">No expenses dated {monthLabel(month)}{cat ? ` in ${cat}` : ""}.</p> : null}</div>
    </>
  );
}
