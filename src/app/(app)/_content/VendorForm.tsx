import { saveVendor } from "@/app/actions/books";
import type { Tables } from "@/lib/database.types";

// Add or edit a vendor (Accounts). Shared by the vendors list and a vendor's page. Without `bank` (their bank details are
// masked on the page) the Pay to field is left out, and saving keeps what's there.
export default function VendorForm({ v, bank = true }: { v?: Tables<"vendors">; bank?: boolean }) {
  return (
    <form action={saveVendor} className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
      {v ? <input type="hidden" name="id" value={v.id} /> : null}
      <label className="block"><span className="label">Name</span><input className="input" name="name" required maxLength={120} defaultValue={v?.name} placeholder="e.g. Sri Sai Printers" /></label>
      <label className="block"><span className="label">What they supply</span><input className="input" name="kind" maxLength={60} defaultValue={v?.kind ?? ""} placeholder="Printing, rent, ads, software…" /></label>
      <label className="block"><span className="label">GSTIN (optional)</span><input className="input uppercase" name="gstin" maxLength={15} defaultValue={v?.gstin ?? ""} placeholder="36ABCDE1234F1Z5" /></label>
      <label className="block"><span className="label">Phone</span><input className="input" name="phone" maxLength={20} defaultValue={v?.phone ?? ""} /></label>
      <label className="block"><span className="label">Email</span><input className="input" type="email" name="email" maxLength={120} defaultValue={v?.email ?? ""} /></label>
      {bank ? <label className="block"><span className="label">Pay to</span><input className="input" name="pay_to" maxLength={300} defaultValue={v?.pay_to ?? ""} placeholder="UPI id, or bank account and IFSC" /></label>
        : <p className="text-sm sm:self-end"><span className="label">Pay to</span>Show it in full above to change it.</p>}
      <label className="block sm:col-span-2 lg:col-span-3"><span className="label">Notes</span><textarea className="input min-h-16" name="notes" maxLength={1000} defaultValue={v?.notes ?? ""} placeholder="Payment terms, contract, contact person…" /></label>
      <div><button className="btn">{v ? "Save" : "Add vendor"}</button></div>
    </form>
  );
}
