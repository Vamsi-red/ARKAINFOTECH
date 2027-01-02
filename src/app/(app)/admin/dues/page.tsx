import type { Metadata } from "next";
import { requireFinance } from "@/lib/auth";
import { messageContext } from "@/lib/messaging";
import { todayIST } from "@/lib/enquiry-query";
import { Flash, PageTitle, Stat, paise, when } from "@/components/app/ui";
import { createAdminClient } from "@/lib/supabase/admin";
import { decideCash } from "@/app/actions/sales";
import WhatsAppPicker from "@/components/app/WhatsAppPicker";
import { dayLabel } from "@/lib/periods";
import { feeLinks } from "@/lib/register";

export const metadata: Metadata = { title: "Fee dues" };
const plus = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

// Every unpaid instalment: overdue, due this week, later. Remind on WhatsApp or record the payment.
export default async function Dues({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { isAdmin } = await requireFinance(); // also /accounts/dues
  const sp = await searchParams;
  const db = createAdminClient(); // Accounts reads dues too; the role is checked above
  const { data: cash } = await db.from("cash_logs").select("*").eq("status", "pending").order("created_at");
  const ppl = cash?.length ? (await db.from("profiles").select("id, full_name").in("id", [...new Set(cash.flatMap((c) => [c.student_id, c.logged_by ?? ""]).filter(Boolean))])).data ?? [] : [];
  const nm = (id: string | null) => ppl.find((p) => p.id === id)?.full_name ?? "-";
  const [{ data }, msg, regs] = await Promise.all([
    db.from("instalments").select("id, amount, due_on, course_id, note, student_id, profiles!instalments_student_id_fkey(full_name, email, phone), courses(title)").is("payment_id", null).order("due_on").limit(500),
    messageContext(),
    feeLinks(),
  ]);
  // agreed fees: with a balance first (new registrations locked, existing students with access), then fully paid in parts in the last 90 days
  const since = new Date(Date.parse(todayIST()) - 90 * 864e5).toISOString(), locked = regs.filter((r) => !r.open), done = regs.filter((r) => r.open && r.parts > 1 && r.lastPaid >= since);
  const who = regs.length ? (await db.from("profiles").select("id, full_name, email").in("id", [...new Set(regs.map((r) => r.studentId))])).data ?? [] : [];
  const rows = data ?? [], today = todayIST(), week = plus(today, 7);
  const groups = [
    { t: "Overdue", tone: "text-red-700", r: rows.filter((d) => d.due_on < today) },
    { t: "Due in the next 7 days", tone: "text-amber-800", r: rows.filter((d) => d.due_on >= today && d.due_on <= week) },
    { t: "Later", tone: "text-slate-600", r: rows.filter((d) => d.due_on > week) },
  ];
  const sum = (r: typeof rows) => r.reduce((a, d) => a + d.amount, 0);
  return (
    <>
      <PageTitle title="Fee dues" sub="Unpaid instalments. Send a reminder on WhatsApp; an admin records the payment on the student's page when it arrives." />
      <Flash ok={sp.ok} error={sp.error} />
      {cash?.length ? <section id="cash" className="card mb-8 scroll-mt-6 border-l-4 border-amber-400"><h2 className="mb-1 font-bold text-navy">Collected by sales: confirm you received it</h2>
        <p className="muted mb-3 text-sm">It counts towards the due, the salesperson&apos;s target and the receipt only after you confirm.</p>
        <ul className="divide-y divide-line text-sm">{cash.map((c) => <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div><p className="font-semibold">{nm(c.student_id)} · {paise(c.amount)} · {c.method}{c.reference ? ` · ref ${c.reference}` : ""}</p><p className="text-slate-500">Logged by {nm(c.logged_by)} · {when(c.created_at)}{c.note ? ` · ${c.note}` : ""}</p></div>
          <div className="flex gap-3">{(["confirm", "reject"] as const).map((d) => <form key={d} action={decideCash}><input type="hidden" name="id" value={c.id} />
            <button name="decision" value={d} className={d === "confirm" ? "btn !py-2" : "text-sm text-red-600 underline"}>{d === "confirm" ? "Confirm received" : "Not received"}</button></form>)}</div></li>)}</ul></section> : null}
      <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3">{groups.map((g) => <Stat key={g.t} label={g.t} value={paise(sum(g.r))} hint={`${g.r.length} instalment${g.r.length === 1 ? "" : "s"}`} />)}</div>
      {locked.length || done.length ? <section className="card mb-6 overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">Agreed fees paid in parts</h2>
        <p className="muted px-5 text-sm">{locked.length} with a balance ({paise(locked.reduce((a, r) => a + r.balance, 0))} to come, {locked.filter((r) => !r.enrolled).length} locked until paid) · {done.length} fully paid in the last 90 days. Amounts before GST.</p>
        <table className="table mt-2"><thead><tr><th>Student</th><th>Course</th><th>Listed</th><th>Agreed</th><th>Paid</th><th>Balance</th><th>Course access</th></tr></thead>
          <tbody>{[...locked, ...done].map((r) => { const p = who.find((x) => x.id === r.studentId); return (
            <tr key={r.code}><td>{isAdmin ? <a className="font-semibold text-navy hover:underline" href={`/admin/students/${r.studentId}`}>{p?.full_name || p?.email}</a> : <span className="font-semibold text-navy">{p?.full_name || p?.email}</span>}<p className="muted text-xs">link {r.code}</p></td>
              <td>{r.titles.join(", ")}</td><td>{paise(r.list)}</td><td>{paise(r.fee)}</td><td>{paise(r.paid)}</td>
              <td className={r.balance ? "font-semibold text-amber-800" : undefined}>{paise(r.balance)}</td>
              <td>{r.open ? <span className="pill bg-emerald-50 text-emerald-700">Open · fully paid</span> : r.enrolled ? <span className="pill bg-sky-50 text-navy">Open · balance due</span> : <span className="pill bg-amber-50 text-amber-800">Locked</span>}</td></tr>); })}</tbody></table>
      </section> : null}
      {groups.map((g) => g.r.length ? (
        <section key={g.t} className="card mb-6 overflow-x-auto p-0"><h2 className={`px-5 pt-5 font-bold ${g.tone}`}>{g.t}</h2>
          <table className="table mt-2"><thead><tr><th>Due</th><th>Student</th><th>Course</th><th>Amount</th><th></th></tr></thead>
            <tbody>{g.r.map((d) => (
              <tr key={d.id}><td className="whitespace-nowrap">{dayLabel(d.due_on)}</td>
                <td>{isAdmin ? <a className="font-semibold text-navy hover:underline" href={`/admin/students/${d.student_id}#instalments`}>{d.profiles?.full_name || d.profiles?.email}</a> : <span className="font-semibold text-navy">{d.profiles?.full_name || d.profiles?.email}</span>}<p className="muted text-xs">{d.profiles?.phone ?? "no phone"}</p></td>
                <td>{d.courses?.title}{d.note ? <p className="muted text-xs">{d.note}</p> : null}</td><td className="font-semibold">{paise(d.amount)}</td>
                <td className="whitespace-nowrap"><div className="flex items-center gap-3">
                  {d.profiles?.phone ? <WhatsAppPicker compact phone={d.profiles.phone} templates={msg.templates} preferred="Payment reminder" vars={msg.vars({ name: d.profiles.full_name, courseId: d.course_id, dueAmount: d.amount, dueOn: d.due_on })} /> : null}
                  {isAdmin ? <a className="text-sm font-semibold text-brand-600 underline" href={`/admin/students/${d.student_id}#instalments`}>Record payment</a> : null}</div></td></tr>
            ))}</tbody></table>
        </section>
      ) : null)}
      {!rows.length ? <p className="muted card text-center">No unpaid instalments. Add a payment plan on a student&apos;s page when someone pays in parts.</p> : null}
    </>
  );
}
