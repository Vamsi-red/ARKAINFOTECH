import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty, PageTitle, Status, paise, when } from "@/components/app/ui";

export const metadata: Metadata = { title: "Payments" };

export default async function Payments() {
  const { profile } = await requireStudent();
  const sb = await createClient();
  const [{ data: payments }, { data: enrolments }, { data: dues }] = await Promise.all([
    sb.from("payments").select("*, courses(title, slug)").eq("student_id", profile.id).order("created_at", { ascending: false }),
    sb.from("enrolments").select("*, courses(title)").eq("student_id", profile.id).order("created_at", { ascending: false }),
    sb.from("instalments").select("id, amount, due_on, note, courses(title)").eq("student_id", profile.id).is("payment_id", null).order("due_on"),
  ]);
  return (
    <>
      <PageTitle title="Payments & enrolments" sub="Your payment history and enrolment record." />
      {dues?.length ? <section className="card mb-6"><h2 className="mb-3 font-bold text-navy">Upcoming fee instalments</h2>
        <ul className="divide-y divide-line">{dues.map((d) => <li key={d.id} className="flex flex-wrap justify-between gap-2 py-2.5 text-sm"><span>{d.courses?.title}</span><span><b>{paise(d.amount)}</b> due {when(d.due_on + "T12:00:00+05:30").split(",")[0]}{/^Balance · link [A-Z0-9]+$/.test(d.note ?? "") ? <a className="ml-3 font-semibold text-brand-600 underline" href={`/enrol/${d.note!.slice(15)}`}>Pay online</a> : null}</span></li>)}</ul>
        <p className="muted mt-3 text-xs">Pay by UPI or bank transfer as agreed and send the reference to Arka on WhatsApp. Your receipt appears here once it&apos;s recorded.</p></section> : null}
      <h2 className="mb-3 text-lg font-bold text-navy">Payment history</h2>
      {payments?.length ? (
        <div className="card mb-10 overflow-x-auto p-0"><table className="table">
          <thead><tr><th>Date</th><th>Course</th><th>Amount</th><th>Status</th><th>Reference</th><th></th></tr></thead>
          <tbody>{payments.map((p) => (
            <tr key={p.id}><td className="whitespace-nowrap">{when(p.created_at)}</td><td>{p.courses?.title}{p.course_ids && p.course_ids.length > 1 ? ` + ${p.course_ids.length - 1} more` : ""}</td><td>{paise(p.amount)}{p.gst_amount ? <span className="block text-xs text-slate-500">incl. GST</span> : null}</td><td><Status s={p.status} /></td>
              <td className="font-mono text-xs text-slate-500">{p.razorpay_payment_id ?? p.razorpay_order_id}</td>
              <td className="whitespace-nowrap"><a className="text-sm font-semibold text-brand-600 underline" href={`/portal/payments/${p.id}`}>View</a>{p.receipt_no ? <> · <a className="text-sm text-brand-600 underline" href={`/receipt/${p.id}`} target="_blank" rel="noopener">Receipt</a></> : null}</td></tr>
          ))}</tbody></table></div>
      ) : <div className="mb-10"><Empty>No payments yet.</Empty></div>}
      <h2 className="mb-3 text-lg font-bold text-navy">Enrolment history</h2>
      {enrolments?.length ? (
        <div className="card overflow-x-auto p-0"><table className="table">
          <thead><tr><th>Date</th><th>Course</th><th>How</th><th>Status</th></tr></thead>
          <tbody>{enrolments.map((e) => <tr key={e.id}><td className="whitespace-nowrap">{when(e.created_at)}</td><td>{e.courses?.title}</td><td>{e.source === "manual" ? "Added by Arka" : "Online purchase"}</td><td><Status s={e.status} /></td></tr>)}</tbody></table></div>
      ) : <Empty>No enrolments yet.</Empty>}
    </>
  );
}
