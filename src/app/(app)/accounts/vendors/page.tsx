import type { Metadata } from "next";
import { requireFinance } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { allRows } from "@/lib/accounts";
import { fyOf } from "@/lib/periods";
import VendorForm from "@/app/(app)/_content/VendorForm";
import { Flash, PageTitle, paise } from "@/components/app/ui";

export const metadata: Metadata = { title: "Vendors" };

// Everyone we pay that isn't on the team: what they supply, paid this financial year and bills still to pay.
export default async function Vendors({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; all?: string }> }) {
  await requireFinance();
  const sp = await searchParams, fy = fyOf(todayIST());
  const db = createAdminClient(); // role checked above
  const [{ data: vendors }, spent] = await Promise.all([
    db.from("vendors").select("*").order("active", { ascending: false }).order("name"),
    allRows((a, b) => db.from("expenses").select("vendor_id, amount, status, paid_on").not("vendor_id", "is", null).in("status", ["paid", "approved"]).order("id").range(a, b)),
  ]);
  const list = (vendors ?? []).filter((v) => v.active || sp.all), hidden = (vendors ?? []).length - list.length;
  const paid = (id: string) => spent.filter((e) => e.vendor_id === id && e.status === "paid" && e.paid_on && e.paid_on >= `${fy}-04-01`).reduce((a, e) => a + e.amount, 0);
  const due = (id: string) => spent.filter((e) => e.vendor_id === id && e.status === "approved").reduce((a, e) => a + e.amount, 0);
  return (
    <>
      <PageTitle title="Vendors" sub={`Who we buy from and pay: their details, payments and bills to pay. Paid = FY ${fy}–${String(fy + 1).slice(2)}.`} />
      <Flash ok={sp.ok} error={sp.error} />
      <details className="card mb-6" open={!vendors?.length}><summary className="cursor-pointer font-bold text-navy">Add a vendor</summary><VendorForm /></details>
      {list.length ? <div className="card overflow-x-auto p-0"><table className="table"><thead><tr><th>Vendor</th><th>Supplies</th><th>GSTIN</th><th>Paid this year</th><th>To pay</th></tr></thead>
        <tbody>{list.map((v) => <tr key={v.id} className={v.active ? undefined : "opacity-60"}><td><a className="font-semibold text-navy underline" href={`/accounts/vendors/${v.id}`}>{v.name}</a>{v.active ? null : <span className="muted text-xs"> · inactive</span>}
          <p className="muted text-xs">{[v.phone, v.email].filter(Boolean).join(" · ")}</p></td><td>{v.kind ?? "-"}</td><td className="font-mono text-xs">{v.gstin ?? "-"}</td>
          <td>{paise(paid(v.id))}</td><td>{due(v.id) ? <span className="font-semibold text-amber-700">{paise(due(v.id))}</span> : "-"}</td></tr>)}</tbody></table></div>
        : <p className="muted card text-center">No vendors yet. Add the ones you pay regularly; then pick them when you record an expense.</p>}
      {hidden ? <p className="mt-3 text-sm"><a className="underline" href="?all=1">Show {hidden} inactive</a></p> : null}
    </>
  );
}
