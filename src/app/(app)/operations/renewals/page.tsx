import type { Metadata } from "next";
import { requireOps } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { dayLabel } from "@/lib/periods";
import { automation } from "@/lib/rules";
import { has, roleOrAdmin } from "@/lib/roles";
import { addMonths, RENEWAL_KINDS, RENEWAL_STATE, renewalState } from "@/lib/ops";
import { deleteRenewal, markRenewed, saveRenewal } from "@/app/actions/operations";
import { Flash, PageTitle, Stat, Status } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";

export const metadata: Metadata = { title: "Renewals" };
type Renewal = { id: string; name: string; kind: string; vendor_id: string | null; amount: number | null; every_months: number | null; due_on: string; owner_id: string | null; note: string | null };
type Pick = { id: string; name: string };
const rs = (p: number) => "₹" + (p / 100).toLocaleString("en-IN");
const every = (m: number | null) => (!m ? "one-off" : m === 1 ? "every month" : m === 12 ? "every year" : `every ${m} months`);

function RenewalForm({ r, owners, vendors }: { r?: Renewal; owners: Pick[]; vendors: Pick[] }) {
  return (
    <form action={saveRenewal} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
      {r ? <input type="hidden" name="id" value={r.id} /> : null}
      <label className="block"><span className="label">What</span><input className="input" name="name" required maxLength={120} defaultValue={r?.name} placeholder="arkainfotech.online domain" /></label>
      <label className="block"><span className="label">Type</span><select className="input" name="kind" defaultValue={r?.kind ?? "software"}>{Object.entries(RENEWAL_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="block"><span className="label">Due on</span><input className="input" type="date" name="due_on" required defaultValue={r?.due_on} /></label>
      <label className="block"><span className="label">Repeats every (months)</span><input className="input" type="number" name="every_months" min={1} max={60} defaultValue={r?.every_months ?? ""} placeholder="12 (empty = one-off)" /></label>
      <label className="block"><span className="label">Costs about (₹)</span><input className="input" type="number" name="amount" min={1} step="any" defaultValue={r?.amount ? r.amount / 100 : ""} placeholder="1200" /></label>
      <label className="block"><span className="label">From</span><select className="input" name="vendor_id" defaultValue={r?.vendor_id ?? ""}><option value="">No vendor</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
      <label className="block"><span className="label">Looked after by</span><select className="input" name="owner_id" defaultValue={r?.owner_id ?? ""}><option value="">The Operations team</option>{owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
      <label className="block"><span className="label">Note</span><input className="input" name="note" maxLength={500} defaultValue={r?.note ?? ""} placeholder="Account: admin@…, auto-renew off" /></label>
      <div><button className="btn">{r ? "Save" : "Add"}</button></div>
    </form>
  );
}

// Everything the company must renew (domain, software, internet, insurance, rent…), with reminders before it's due.
export default async function Renewals({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireOps();
  const sp = await searchParams, today = todayIST(), db = createAdminClient(); // role checked above
  const [{ data: list }, { data: staff }, { data: vendors }, rules] = await Promise.all([
    db.from("renewals").select("id, name, kind, vendor_id, amount, every_months, due_on, owner_id, note").order("due_on"),
    db.from("profiles").select("id, full_name, email, role, extra_roles").or(roleOrAdmin("operations")).eq("is_demo", false).order("full_name"),
    db.from("vendors").select("id, name").order("name"),
    automation(),
  ]);
  const all = list ?? [], soon = rules.renewals.n;
  const owners = (staff ?? []).filter((p) => p.role === "admin" || has(p, "operations")).map((p) => ({ id: p.id, name: p.full_name || p.email || "Someone" }));
  const vendorList = (vendors ?? []).map((v) => ({ id: v.id, name: v.name }));
  const state = (r: Renewal) => renewalState(r.due_on, today, soon);
  const yearly = all.reduce((a, r) => a + (r.amount && r.every_months ? Math.round((r.amount * 12) / r.every_months) : 0), 0);
  const who = (id: string | null) => (id ? owners.find((o) => o.id === id)?.name ?? "someone who left" : "the Operations team");
  return (
    <>
      <PageTitle title="Renewals" sub={`Domains, software, internet, insurance, rent and licences: when each is due. Whoever looks after it gets a reminder ${soon} days before and on the day (Admin → Rules).`} />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="On the list" value={all.length} />
        <Stat label="Overdue" value={all.filter((r) => state(r) === "overdue").length} />
        <Stat label={`Due in ${soon} days`} value={all.filter((r) => state(r) === "soon").length} />
        <Stat label="Repeating costs a year" value={yearly ? rs(yearly) : "–"} hint="from the amounts entered" />
      </div>
      <details className="card mb-6" open={!all.length}><summary className="cursor-pointer font-bold text-navy">Add a renewal</summary><div className="mt-3"><RenewalForm owners={owners} vendors={vendorList} /></div></details>
      <ul className="space-y-3">{all.map((r) => { const st = state(r), next = r.every_months ? addMonths(r.due_on, r.every_months) : ""; return (
        <li key={r.id} id={`r-${r.id}`} className={`card scroll-mt-6 ${st === "overdue" ? "border-l-4 border-red-400" : st === "soon" ? "border-l-4 border-amber-400" : ""}`}>
          <p className="text-sm"><b className="text-navy">{r.name}</b> <Status s={RENEWAL_STATE[st][1]} label={RENEWAL_STATE[st][0]} /></p>
          <p className="muted text-sm">{RENEWAL_KINDS[r.kind as keyof typeof RENEWAL_KINDS]} · due {dayLabel(r.due_on)} · {every(r.every_months)}{r.amount ? ` · about ${rs(r.amount)}` : ""}{r.vendor_id ? ` · ${vendorList.find((v) => v.id === r.vendor_id)?.name ?? ""}` : ""} · looked after by {who(r.owner_id)}</p>
          {r.note ? <p className="text-sm text-slate-600">{r.note}</p> : null}
          <div className="mt-2 flex flex-wrap gap-4 text-sm">
            <details><summary className="cursor-pointer font-semibold text-brand-600">Renewed</summary>
              <form action={markRenewed} className="mt-2 grid gap-2 sm:grid-cols-3 sm:items-end">
                <input type="hidden" name="id" value={r.id} /><input type="hidden" name="was" value={r.due_on} />
                <label className="block"><span className="label">Next due</span><input className="input" type="date" name="next_due" defaultValue={next} min={r.due_on} /></label>
                <label className="block"><span className="label">It cost (₹)</span><input className="input" type="number" name="cost" min={1} step="any" defaultValue={r.amount ? r.amount / 100 : ""} /></label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="to_accounts" className="h-4 w-4" /> Send the bill to Accounts to pay</label>
                <p className="muted text-xs sm:col-span-3">Leave Next due empty if it won&apos;t come up again: it leaves the list. Tick the box when Accounts still has to pay it; it lands in their To pay list.</p>
                <div><button className="btn">Mark as renewed</button></div>
              </form></details>
            <details><summary className="cursor-pointer text-slate-500">Edit</summary><div className="mt-3"><RenewalForm r={r} owners={owners} vendors={vendorList} /></div>
              <form action={deleteRenewal} className="mt-2"><input type="hidden" name="id" value={r.id} /><Confirm message={`Remove ${r.name} from the list? The history keeps a record.`} className="text-xs text-red-600 underline">Remove from the list</Confirm></form></details>
          </div>
        </li>); })}
        {!all.length ? <li className="muted card text-center">Nothing yet. Add the domain, hosting, software subscriptions, internet, insurance and rent agreement, with their due dates.</li> : null}</ul>
    </>
  );
}
