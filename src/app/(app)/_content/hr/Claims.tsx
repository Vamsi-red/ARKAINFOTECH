import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { EXPENSE_CATEGORIES, EXPENSE_STATUS, PAY_METHODS } from "@/lib/accounts";
import { claimExpense, withdrawClaim } from "@/app/actions/accounts";
import { Status, paise } from "@/components/app/ui";
import Uploader from "@/components/app/Uploader";
import Confirm from "@/components/app/Confirm";
import type { ReactNode } from "react";
import { dayLabel } from "@/lib/periods";

// In My HR: claim back money spent on work, and follow your claims (Accounts approves, then pays).
export default async function Claims({ me, flash }: { me: string; flash: ReactNode }) {
  const sb = await createClient(); // RLS: your own claims and their bills
  const { data } = await sb.from("expenses").select("*").eq("claimed_by", me).order("created_at", { ascending: false }).limit(20);
  const bills = (data ?? []).map((e) => e.bill_path).filter((x): x is string => !!x);
  const signed = bills.length ? (await sb.storage.from("accounts-files").createSignedUrls(bills, 3600)).data ?? [] : [];
  const id = crypto.randomUUID(), today = todayIST();
  return (
    <section id="claims" className="card mt-6 scroll-mt-6">
      <h2 className="font-bold text-navy">Expense claims</h2>
      {flash ? <div className="mt-3">{flash}</div> : null}
      <p className="muted text-sm">Spent your own money on work (travel, supplies, a client lunch)? Claim it back with the bill: Accounts approves it and pays you.</p>
      <details className="mt-3" open={!data?.length}>
        <summary className="cursor-pointer text-sm font-semibold text-brand-600">New claim</summary>
        <form action={claimExpense} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <input type="hidden" name="id" value={id} />
          <label className="block"><span className="label">Spent on</span><input className="input" type="date" name="spent_on" defaultValue={today} max={today} required /></label>
          <label className="block"><span className="label">Category</span><select className="input" name="category" required defaultValue="">
            <option value="" disabled>Pick one</option>{EXPENSE_CATEGORIES.filter((c) => c !== "Salaries").map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="block"><span className="label">Amount (₹)</span><input className="input" name="amount" inputMode="decimal" required placeholder="0" /></label>
          <label className="block sm:col-span-2"><span className="label">What for</span><input className="input" name="description" required maxLength={300} placeholder="e.g. Auto to the college fair and back" /></label>
          <Uploader bucket="accounts-files" folder={`expenses/${id}`} name="bill_path" accept="image/*,application/pdf" label="Bill or receipt" />
          <div className="flex items-end"><button className="btn">Send claim</button></div>
        </form>
      </details>
      {data?.length ? <table className="table mt-4"><thead><tr><th>Spent on</th><th>What</th><th>Amount</th><th>Status</th><th></th></tr></thead>
        <tbody>{data.map((e) => {
          const url = signed.find((s) => s.path === e.bill_path)?.signedUrl;
          return <tr key={e.id}><td className="whitespace-nowrap">{dayLabel(e.spent_on)}</td>
            <td><p>{e.description}</p><p className="muted text-xs">{e.category}{url ? <> · <a className="underline" href={url} target="_blank" rel="noopener">bill</a></> : null}</p></td>
            <td className="font-semibold">{paise(e.amount)}</td>
            <td><Status s={EXPENSE_STATUS[e.status]?.[1] ?? e.status} label={e.status === "approved" ? "Approved, to be paid" : EXPENSE_STATUS[e.status]?.[0]} />
              {e.status === "paid" ? <p className="muted mt-1 text-xs">{PAY_METHODS[e.paid_via as keyof typeof PAY_METHODS] ?? ""} · {e.paid_on ? dayLabel(e.paid_on) : ""}</p> : null}
              {e.status === "rejected" && e.note ? <p className="mt-1 max-w-56 text-xs text-red-700">{e.note}</p> : null}</td>
            <td>{e.status === "submitted" ? <form action={withdrawClaim}><input type="hidden" name="id" value={e.id} /><Confirm message="Withdraw this claim?" className="text-xs text-red-600 underline">Withdraw</Confirm></form> : null}</td></tr>;
        })}</tbody></table> : null}
    </section>
  );
}
