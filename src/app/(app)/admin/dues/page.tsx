import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { messageContext } from "@/lib/messaging";
import { todayIST } from "@/lib/enquiry-query";
import { PageTitle, Stat, paise } from "@/components/app/ui";
import WhatsAppPicker from "@/components/app/WhatsAppPicker";

export const metadata: Metadata = { title: "Fee dues" };
const plus = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

// Every unpaid instalment: overdue, due this week, later. Remind on WhatsApp or record the payment.
export default async function Dues() {
  await requireAdmin();
  const sb = await createClient();
  const [{ data }, msg] = await Promise.all([
    sb.from("instalments").select("id, amount, due_on, course_id, note, student_id, profiles!instalments_student_id_fkey(full_name, email, phone), courses(title)").is("payment_id", null).order("due_on").limit(500),
    messageContext(),
  ]);
  const rows = data ?? [], today = todayIST(), week = plus(today, 7);
  const groups = [
    { t: "Overdue", tone: "text-red-700", r: rows.filter((d) => d.due_on < today) },
    { t: "Due in the next 7 days", tone: "text-amber-800", r: rows.filter((d) => d.due_on >= today && d.due_on <= week) },
    { t: "Later", tone: "text-slate-600", r: rows.filter((d) => d.due_on > week) },
  ];
  const sum = (r: typeof rows) => r.reduce((a, d) => a + d.amount, 0);
  return (
    <>
      <PageTitle title="Fee dues" sub="Unpaid instalments. Send a reminder on WhatsApp, then record the payment on the student's page when it arrives." />
      <div className="mb-8 grid gap-4 sm:grid-cols-3">{groups.map((g) => <Stat key={g.t} label={g.t} value={paise(sum(g.r))} hint={`${g.r.length} instalment${g.r.length === 1 ? "" : "s"}`} />)}</div>
      {groups.map((g) => g.r.length ? (
        <section key={g.t} className="card mb-6 overflow-x-auto p-0"><h2 className={`px-5 pt-5 font-bold ${g.tone}`}>{g.t}</h2>
          <table className="table mt-2"><thead><tr><th>Due</th><th>Student</th><th>Course</th><th>Amount</th><th></th></tr></thead>
            <tbody>{g.r.map((d) => (
              <tr key={d.id}><td className="whitespace-nowrap">{d.due_on}</td>
                <td><a className="font-semibold text-navy hover:underline" href={`/admin/students/${d.student_id}#instalments`}>{d.profiles?.full_name || d.profiles?.email}</a><p className="muted text-xs">{d.profiles?.phone ?? "no phone"}</p></td>
                <td>{d.courses?.title}{d.note ? <p className="muted text-xs">{d.note}</p> : null}</td><td className="font-semibold">{paise(d.amount)}</td>
                <td className="whitespace-nowrap"><div className="flex items-center gap-3">
                  {d.profiles?.phone ? <WhatsAppPicker compact phone={d.profiles.phone} templates={msg.templates} preferred="Payment reminder" vars={msg.vars({ name: d.profiles.full_name, courseId: d.course_id, dueAmount: d.amount, dueOn: d.due_on })} /> : null}
                  <a className="text-sm font-semibold text-brand-600 underline" href={`/admin/students/${d.student_id}#instalments`}>Record payment</a></div></td></tr>
            ))}</tbody></table>
        </section>
      ) : null)}
      {!rows.length ? <p className="muted card text-center">No unpaid instalments. Add a payment plan on a student&apos;s page when someone pays in parts.</p> : null}
    </>
  );
}
