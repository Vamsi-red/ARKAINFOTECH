import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { enrolStudent, setEnrolmentStatus, updateStudent } from "@/app/actions/admin";
import { Flash, PageTitle, Status, paise, when } from "@/components/app/ui";
import RecordPayment from "./RecordPayment";

export const metadata: Metadata = { title: "Student" };

export default async function Student({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sb = await createClient();
  const [{ data: s }, { data: enrolments }, { data: payments }, { data: courses }] = await Promise.all([
    sb.from("profiles").select("*").eq("id", id).maybeSingle(),
    sb.from("enrolments").select("*, courses(title), batches(name)").eq("student_id", id).order("created_at", { ascending: false }),
    sb.from("payments").select("*, courses(title)").eq("student_id", id).order("created_at", { ascending: false }),
    sb.from("courses").select("id, title, fee, batches(id, name, starts_on)").order("sort_order"),
  ]);
  if (!s) notFound();
  const has = new Set((enrolments ?? []).filter((e) => e.status === "active").map((e) => e.course_id));
  return (
    <>
      <PageTitle title={s.full_name || s.email || "Student"} sub={<><a className="underline" href="/admin/students">← All students</a> · joined {when(s.created_at)}</>} />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="grid gap-6 xl:grid-cols-[1fr_1.5fr]">
        <form action={updateStudent} className="card space-y-3">
          <h2 className="font-bold text-navy">Details</h2><input type="hidden" name="id" value={s.id} />
          <label className="block"><span className="label">Email</span><input className="input bg-mist" value={s.email ?? ""} disabled /></label>
          <label className="block"><span className="label">Name</span><input className="input" name="full_name" defaultValue={s.full_name} /></label>
          <label className="block"><span className="label">Phone</span><input className="input" name="phone" defaultValue={s.phone ?? ""} /></label>
          <div className="flex flex-wrap gap-2"><button className="btn">Save</button>
            {s.phone ? <a className="btn-ghost" href={`https://wa.me/${s.phone.replace(/\D/g, "").replace(/^(\d{10})$/, "91$1")}`} target="_blank" rel="noopener">WhatsApp</a> : null}</div>
        </form>
        <section className="card">
          <h2 className="mb-3 font-bold text-navy">Enrolments</h2>
          {enrolments?.length ? <ul className="mb-5 divide-y divide-line">{enrolments.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <div><p className="font-medium">{e.courses?.title}{e.batches ? <span className="muted"> · {e.batches.name}</span> : null}</p><p className="muted">{e.source === "manual" ? "Added manually" : "Paid online"} · {when(e.created_at)}</p></div>
              <div className="flex items-center gap-3"><Status s={e.status} />
                <form action={setEnrolmentStatus}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="student_id" value={s.id} />
                  <input type="hidden" name="status" value={e.status === "active" ? "revoked" : "active"} />
                  <button className="text-sm underline">{e.status === "active" ? "Remove access" : "Restore access"}</button></form></div>
            </li>))}</ul> : <p className="muted mb-5">No enrolments.</p>}
          <form action={enrolStudent} className="flex flex-wrap gap-2 border-t border-line pt-4">
            <input type="hidden" name="student_id" value={s.id} />
            <select className="input max-w-xs" name="course_id" required aria-label="Course"><option value="">Enrol in a course (e.g. paid on WhatsApp)…</option>
              {(courses ?? []).filter((c) => !has.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
            <select className="input max-w-xs" name="batch_id" aria-label="Batch"><option value="">No batch</option>
              {(courses ?? []).flatMap((c) => c.batches.map((b) => <option key={b.id} value={b.id}>{c.title} · {b.name} ({b.starts_on})</option>))}</select>
            <button className="btn">Enrol</button>
          </form>
        </section>
      </div>
      <div className="mt-6"><RecordPayment studentId={s.id} courses={courses ?? []} /></div>
      <section className="card mt-6 overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">Payments</h2>
        <table className="table mt-2"><thead><tr><th>Date</th><th>Course</th><th>Amount</th><th>Status</th><th>How</th><th>Receipt</th></tr></thead>
          <tbody>{(payments ?? []).map((p) => <tr key={p.id}><td>{when(p.paid_at ?? p.created_at)}</td><td>{p.courses?.title}</td><td>{paise(p.amount)}</td><td><Status s={p.status} /></td>
            <td className="text-xs">{p.provider === "manual" ? `${(p.method ?? "").toUpperCase()}${p.reference ? ` · ${p.reference}` : ""}` : <span className="font-mono">{p.razorpay_payment_id ?? p.razorpay_order_id}</span>}</td>
            <td>{p.receipt_no ? <a className="text-sm text-brand-600 underline" href={`/receipt/${p.id}`} target="_blank" rel="noopener">ARKA-{p.receipt_no}</a> : "-"}</td></tr>)}</tbody></table>
        {!payments?.length ? <p className="muted p-5">No payments.</p> : null}</section>
    </>
  );
}
