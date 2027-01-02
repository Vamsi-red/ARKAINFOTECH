import type { Metadata } from "next";
import FeeStatus from "@/app/(app)/portal/FeeStatus";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty, Flash, PageTitle, Status, paise, when } from "@/components/app/ui";
import { askRefund } from "@/app/actions/student";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Payments" };
const REFUND: Record<string, [string, string]> = { requested: ["Refund asked", "bg-amber-50 text-amber-800"], pending: ["Refund approved, on its way", "bg-sky-50 text-navy"],
  paid: ["Refunded", "bg-emerald-50 text-emerald-700"], declined: ["Refund declined", "bg-red-50 text-red-700"], cancelled: ["Refund cancelled", "bg-mist text-slate-600"] };

export default async function Payments({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ profile }, sp] = await Promise.all([requireStudent(), searchParams]);
  const sb = await createClient();
  const [{ data: payments }, { data: enrolments }, { data: dues }] = await Promise.all([
    sb.from("payments").select("*, courses(title, slug)").eq("student_id", profile.id).order("created_at", { ascending: false }),
    sb.from("enrolments").select("*, courses(title)").eq("student_id", profile.id).order("created_at", { ascending: false }),
    sb.from("instalments").select("id, amount, due_on, note, courses(title)").eq("student_id", profile.id).is("payment_id", null).order("due_on"),
  ]);
  const paidIds = (payments ?? []).filter((p) => p.status === "paid" || p.status === "refunded").map((p) => p.id);
  const { data: refunds } = paidIds.length ? await sb.from("refunds").select("payment_id, amount, status, decline_reason, paid_on, created_at").in("payment_id", paidIds).order("created_at") : { data: [] };
  return (
    <>
      <PageTitle title="Payments & enrolments" sub="Your payment history and enrolment record." />
      <Flash ok={sp.ok} error={sp.error} />
      <FeeStatus studentId={profile.id} />
      {dues?.length ? <section className="card mb-6"><h2 className="mb-3 font-bold text-navy">Upcoming fee instalments</h2>
        <ul className="divide-y divide-line">{dues.map((d) => <li key={d.id} className="flex flex-wrap justify-between gap-2 py-2.5 text-sm"><span>{d.courses?.title}</span><span><b>{paise(d.amount)}</b> due {when(d.due_on + "T12:00:00+05:30").split(",")[0]}{/^Balance · link [A-Z0-9]+$/.test(d.note ?? "") ? <a className="ml-3 font-semibold text-brand-600 underline" href={`/enrol/${d.note!.slice(15)}`}>Pay online</a> : null}</span></li>)}</ul>
        <p className="muted mt-3 text-xs">Pay by UPI or bank transfer as agreed and send the reference to Arka on WhatsApp. Your receipt appears here once it&apos;s recorded.</p></section> : null}
      <h2 className="mb-3 text-lg font-bold text-navy">Payment history</h2>
      {payments?.length ? (
        <div className="card mb-10 overflow-x-auto p-0"><table className="table">
          <thead><tr><th>Date</th><th>Course</th><th>Amount</th><th>Status</th><th>Reference</th><th></th></tr></thead>
          <tbody>{payments.map((p) => {
            const mine = (refunds ?? []).filter((r) => r.payment_id === p.id), back = mine.filter((r) => r.status === "paid" || r.status === "pending").reduce((a, r) => a + r.amount, 0);
            const canAsk = p.status === "paid" && !mine.some((r) => r.status === "requested") && back < p.amount;
            return (
            <tr key={p.id} id={`p-${p.id}`} className="scroll-mt-6"><td className="whitespace-nowrap">{when(p.created_at)}</td>
              <td>{p.courses?.title}{p.course_ids && p.course_ids.length > 1 ? ` + ${p.course_ids.length - 1} more` : ""}{p.renewal ? <span className="block text-xs text-slate-500">Access renewal</span> : null}
                {mine.map((r, i) => <p key={i} className="mt-1 text-xs"><span className={`pill ${REFUND[r.status]?.[1]}`}>{REFUND[r.status]?.[0]}</span> {paise(r.amount)}{r.status === "paid" && r.paid_on ? ` on ${dayLabel(r.paid_on)}` : ""}{r.status === "declined" && r.decline_reason ? `: ${r.decline_reason}` : ""}</p>)}
                {canAsk ? <details className="mt-1"><summary className="cursor-pointer text-xs text-slate-500 underline">Ask for a refund</summary>
                  <form action={askRefund} className="mt-2 grid max-w-sm gap-2"><input type="hidden" name="payment_id" value={p.id} />
                    <textarea className="input min-h-16 text-sm" name="reason" required minLength={10} maxLength={500} placeholder="Why you'd like a refund" aria-label="Reason for the refund" />
                    <input className="input text-sm" name="amount" inputMode="decimal" placeholder={`Amount (₹), blank = ${paise(p.amount - back)}`} aria-label="Amount (₹)" />
                    <p className="muted text-xs">Accounts looks at it against our refund policy and replies by email.</p>
                    <div><button className="btn-ghost !py-1.5 text-sm">Send request</button></div></form></details> : null}</td>
              <td>{paise(p.amount)}{p.gst_amount ? <span className="block text-xs text-slate-500">incl. GST</span> : null}</td><td><Status s={p.status} /></td>
              <td className="font-mono text-xs text-slate-500">{p.razorpay_payment_id ?? p.razorpay_order_id}</td>
              <td className="whitespace-nowrap"><a className="text-sm font-semibold text-brand-600 underline" href={`/portal/payments/${p.id}`}>View</a>{p.receipt_no ? <> · <a className="text-sm text-brand-600 underline" href={`/receipt/${p.id}`} target="_blank" rel="noopener">Receipt</a></> : null}</td></tr>); })}</tbody></table></div>
      ) : <div className="mb-10"><Empty>No payments yet.</Empty></div>}
      <h2 className="mb-3 text-lg font-bold text-navy">Enrolment history</h2>
      {enrolments?.length ? (
        <div className="card overflow-x-auto p-0"><table className="table">
          <thead><tr><th>Date</th><th>Course</th><th>How</th><th>Access</th><th>Status</th></tr></thead>
          <tbody>{enrolments.map((e) => <tr key={e.id}><td className="whitespace-nowrap">{when(e.created_at)}</td><td>{e.courses?.title}</td><td>{e.source === "manual" ? "Added by Arka" : "Online purchase"}</td>
            <td className="whitespace-nowrap">{e.access_until ? `until ${when(e.access_until + "T12:00:00+05:30").split(",")[0]}` : "Lifetime"}</td><td><Status s={e.status} /></td></tr>)}</tbody></table></div>
      ) : <Empty>No enrolments yet.</Empty>}
    </>
  );
}
