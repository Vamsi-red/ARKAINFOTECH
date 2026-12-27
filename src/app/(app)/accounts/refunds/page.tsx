import type { Metadata } from "next";
import { approvalLimits, overLimit } from "@/lib/rules";
import { requireFinance } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { REFUND_METHODS, REFUND_STATUS, refundedOn } from "@/lib/accounts";
import { cancelRefund, decideRefundRequest, payRefund, requestRefund } from "@/app/actions/accounts";
import { Flash, PageTitle, Status, paise, when } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Refunds" };
const PAY = "id, amount, status, receipt_no, paid_at, courses(title), profiles!payments_student_id_fkey(full_name, email, phone)";

// Refunds: start one against a payment (from Payments, or by receipt number), then mark it paid once the money is sent.
export default async function Refunds({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; payment?: string; receipt?: string }> }) {
  const { isAdmin } = await requireFinance();
  const [sp, lim] = await Promise.all([searchParams, approvalLimits()]);
  const db = createAdminClient(); // role checked above
  const today = todayIST();
  const receipt = Number((sp.receipt ?? "").replace(/^ARKA-/i, "").trim());
  const { data: pay } = /^[0-9a-f-]{36}$/.test(sp.payment ?? "") ? await db.from("payments").select(PAY).eq("id", sp.payment!).maybeSingle()
    : Number.isInteger(receipt) && receipt > 0 ? await db.from("payments").select(PAY).eq("receipt_no", receipt).maybeSingle() : { data: null };
  const done = pay ? await refundedOn(pay.id) : null, left = pay && done ? pay.amount - done.paid - done.pending : 0;
  const { data: list } = await db.from("refunds").select("*").order("created_at", { ascending: false }).limit(200);
  const pids = [...new Set((list ?? []).map((r) => r.payment_id))];
  const { data: pays } = pids.length ? await db.from("payments").select(PAY).in("id", pids) : { data: [] };
  const pOf = (id: string) => (pays ?? []).find((p) => p.id === id);
  const asked = (list ?? []).filter((r) => r.status === "requested"), pending = (list ?? []).filter((r) => r.status === "pending"), past = (list ?? []).filter((r) => r.status !== "pending" && r.status !== "requested");
  const who = (id: string) => { const p = pOf(id); return <><p className="font-semibold">{p?.profiles?.full_name || p?.profiles?.email || "-"}</p><p className="muted text-xs">{p?.courses?.title}{p?.receipt_no ? ` · ARKA-${p.receipt_no}` : ""}</p></>; };

  return (
    <>
      <PageTitle title="Refunds" sub="Money going back to students. Start one from Payments (the Refund link) or by receipt number." />
      <Flash ok={sp.ok} error={sp.error} />

      <section className="card mb-6">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="block"><span className="label">Receipt number</span><input className="input" name="receipt" defaultValue={sp.receipt} placeholder="ARKA-1042" /></label>
          <button className="btn-ghost">Find payment</button>
        </form>
        {sp.receipt && !pay ? <p className="mt-3 text-sm text-red-700">No payment with that receipt number.</p> : null}
        {pay ? <div className="mt-4 border-t border-line pt-4">
          <p className="font-semibold text-navy">{pay.profiles?.full_name || pay.profiles?.email} · {pay.courses?.title}</p>
          <p className="muted text-sm">Receipt ARKA-{pay.receipt_no} · paid {paise(pay.amount)} on {when(pay.paid_at)}
            {done?.paid ? ` · ${paise(done.paid)} refunded` : ""}{done?.pending ? ` · ${paise(done.pending)} waiting to be paid out` : ""}</p>
          {pay.status !== "paid" ? <p className="mt-3 text-sm">This payment is {pay.status === "refunded" ? "already fully refunded" : "not paid"}, so it can&apos;t be refunded.</p>
            : left <= 0 ? <p className="mt-3 text-sm">Everything on this payment is already refunded or waiting to be paid out.</p>
            : <form action={requestRefund} className="mt-3 grid gap-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
              <input type="hidden" name="payment_id" value={pay.id} />
              <label className="block"><span className="label">Amount (₹)</span><input className="input" name="amount" inputMode="decimal" defaultValue={left / 100} required /></label>
              <label className="block"><span className="label">Reason</span><input className="input" name="reason" required maxLength={500} placeholder="e.g. Batch cancelled, left in the first week" /></label>
              <button className="btn">Add refund</button>
            </form>}
        </div> : null}
      </section>

      {asked.length ? <section id="requests" className="card mb-6 scroll-mt-6 overflow-x-auto p-0">
        <h2 className="px-5 pt-5 font-bold text-navy">Asked by students ({asked.length})</h2>
        <p className="muted px-5 text-sm">Accept (you can lower the amount) to move it to &quot;To pay out&quot;, or decline with a reason. The student is told either way.</p>
        <table className="table mt-2"><thead><tr><th>Student</th><th>Asked for</th><th>Their reason</th><th>Decide</th></tr></thead>
          <tbody>{asked.map((r) => <tr key={r.id}><td>{who(r.payment_id)}</td><td className="font-semibold">{paise(r.amount)}<p className="muted text-xs font-normal">paid {paise(pOf(r.payment_id)?.amount ?? 0)}</p></td>
            <td className="max-w-64 text-sm">{r.reason}<p className="muted text-xs">Asked {when(r.created_at)}</p></td>
            <td><form action={decideRefundRequest} className="flex flex-wrap items-center gap-2"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="decision" value="accept" />
                <input className="input !w-28 !py-1.5 text-sm" name="amount" inputMode="decimal" defaultValue={r.amount / 100} aria-label="Amount to refund (₹)" /><button className="btn !py-2">Accept</button></form>
              <form action={decideRefundRequest} className="mt-2 flex flex-wrap items-center gap-2"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="decision" value="decline" />
                <input className="input !w-48 !py-1.5 text-sm" name="reason" maxLength={500} placeholder="Why it's declined" aria-label="Why it's declined" /><button className="btn-ghost !py-1.5 text-sm">Decline</button></form></td></tr>)}</tbody></table>
      </section> : null}

      <section id="pending" className="card mb-6 overflow-x-auto p-0">
        <h2 className="px-5 pt-5 font-bold text-navy">To pay out ({pending.length}{pending.length ? ` · ${paise(pending.reduce((a, r) => a + r.amount, 0))}` : ""})</h2>
        <p className="muted px-5 text-sm">Send the money (Razorpay dashboard, UPI or bank), then mark it paid here. The student gets an email; a payment that&apos;s fully refunded is marked refunded.</p>
        {pending.length ? <table className="table mt-2"><thead><tr><th>Student</th><th>Amount</th><th>Reason</th><th>Paid out</th></tr></thead>
          <tbody>{pending.map((r) => <tr key={r.id}><td>{who(r.payment_id)}</td><td className="font-semibold">{paise(r.amount)}</td><td className="max-w-64 text-sm">{r.reason}<p className="muted text-xs">Added {when(r.created_at)}</p></td>
            <td><div className="flex flex-wrap items-center gap-2">
              {overLimit(lim, "refund", r.amount, isAdmin) ? <span className="pill bg-amber-50 text-amber-800">Over {paise(lim.refund)}: an admin marks it paid</span> : <form action={payRefund} className="flex flex-wrap items-center gap-2"><input type="hidden" name="id" value={r.id} />
                <select className="input !w-auto !py-1.5 text-sm" name="method" aria-label="Sent by" defaultValue="razorpay">{Object.entries(REFUND_METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <input className="input !w-32 !py-1.5 text-sm" name="reference" placeholder="Reference" aria-label="Reference" maxLength={120} />
                <input className="input !w-auto !py-1.5 text-sm" type="date" name="paid_on" defaultValue={today} max={today} aria-label="Sent on" />
                <label className="flex items-center gap-1 text-xs" title="Only when this completes a full refund of the payment, and no other payment covers the course"><input type="checkbox" name="end_access" defaultChecked /> End course access if fully refunded</label>
                <button className="btn !py-2">Mark paid</button></form>}
              <form action={cancelRefund}><input type="hidden" name="id" value={r.id} /><Confirm message={`Cancel this refund of ${paise(r.amount)}?`} className="text-xs text-red-600 underline">Cancel</Confirm></form>
            </div></td></tr>)}</tbody></table> : <p className="muted px-5 pb-5 pt-2 text-sm">Nothing to pay out.</p>}
      </section>

      {past.length ? <section className="card overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">Earlier refunds</h2>
        <table className="table mt-2"><thead><tr><th>Student</th><th>Amount</th><th>Reason</th><th>Status</th></tr></thead>
          <tbody>{past.map((r) => <tr key={r.id}><td>{who(r.payment_id)}</td><td className="font-semibold">{paise(r.amount)}</td><td className="max-w-64 text-sm">{r.reason}{r.decline_reason ? <p className="muted text-xs">Declined: {r.decline_reason}</p> : null}</td>
            <td><Status s={REFUND_STATUS[r.status][1]} label={REFUND_STATUS[r.status][0]} />{r.status === "paid" ? <p className="muted mt-1 text-xs">{REFUND_METHODS[r.method as keyof typeof REFUND_METHODS] ?? ""} · {r.paid_on ? dayLabel(r.paid_on) : ""}{r.reference ? ` · ${r.reference}` : ""}</p> : null}</td></tr>)}</tbody></table>
      </section> : null}
    </>
  );
}
