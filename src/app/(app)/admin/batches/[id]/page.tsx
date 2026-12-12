import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { completeEnrolments, undoCompletion } from "@/app/actions/completion";
import { Flash, PageTitle, paise, when } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";

export const metadata: Metadata = { title: "Batch students" };

export default async function Roster({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sb = await createClient();
  const { data: b } = await sb.from("batches").select("*, courses(id, title, fee)").eq("id", id).maybeSingle();
  if (!b) notFound();
  const { data: rows } = await sb.from("enrolments").select("id, student_id, status, created_at, completed_at, certificate_code, profiles(full_name, email, phone)")
    .eq("batch_id", id).order("created_at");
  const ids = (rows ?? []).map((r) => r.student_id);
  const { data: pays } = ids.length ? await sb.from("payments").select("student_id, amount, list_amount").eq("course_id", b.course_id).eq("status", "paid").in("student_id", ids) : { data: [] };
  const mine = (sid: string) => (pays ?? []).filter((p) => p.student_id === sid);
  const paid = (sid: string) => mine(sid).reduce((a, p) => a + p.amount, 0);
  const discount = (sid: string) => mine(sid).reduce((a, p) => a + Math.max(0, (p.list_amount ?? p.amount) - p.amount), 0);
  const active = (rows ?? []).filter((r) => r.status === "active");
  const pending = active.filter((r) => !r.completed_at);
  const fee = (b.courses?.fee ?? 0) * 100;
  const phones = active.map((r) => r.profiles?.phone).filter(Boolean).join(", ");
  return (
    <>
      <PageTitle title={`${b.courses?.title} · ${b.name}`} sub={<><a className="underline" href="/admin/batches">← Batches</a> · starts {b.starts_on}{b.schedule ? ` · ${b.schedule}` : ""} · {active.length} active · {active.length - pending.length} completed</>}>
        {pending.length ? <form action={completeEnrolments}><input type="hidden" name="batch_id" value={id} /><input type="hidden" name="all" value="1" />
          <Confirm message={`Mark all ${pending.length} remaining students as completed and issue their certificates?`} className="btn">Complete all &amp; issue certificates</Confirm></form> : null}
      </PageTitle>
      <Flash ok={sp.ok} error={sp.error} />
      <section className="card overflow-x-auto p-0">
        <table className="table"><thead><tr><th>Student</th><th>Phone</th><th>Joined</th><th>Paid</th><th>Status</th><th></th></tr></thead>
          <tbody>{(rows ?? []).map((r) => {
            const due = fee - paid(r.student_id) - discount(r.student_id); // coupon discounts count as settled
            return (
              <tr key={r.id} className={r.status !== "active" ? "opacity-50" : undefined}>
                <td><a className="font-semibold text-navy hover:underline" href={`/admin/students/${r.student_id}`}>{r.profiles?.full_name || r.profiles?.email}</a><p className="muted">{r.profiles?.email}</p></td>
                <td>{r.profiles?.phone ? <a className="underline" href={`https://wa.me/${r.profiles.phone.replace(/\D/g, "").replace(/^(\d{10})$/, "91$1")}`} target="_blank" rel="noopener">{r.profiles.phone}</a> : "-"}</td>
                <td>{when(r.created_at)}</td>
                <td>{paise(paid(r.student_id))}{due > 0 ? <p className="text-xs font-semibold text-amber-700">{paise(due)} due</p> : null}</td>
                <td>{r.status !== "active" ? "Access removed" : r.completed_at ? <a className="pill bg-emerald-50 text-emerald-700" href={`/certificate/${r.certificate_code}`} target="_blank" rel="noopener">Completed · certificate</a> : <span className="pill bg-mist text-navy">Learning</span>}</td>
                <td className="whitespace-nowrap">{r.status === "active" ? r.completed_at ? (
                  <form action={undoCompletion}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="batch_id" value={id} />
                    <Confirm message="Undo completion? Their certificate link will stop verifying." className="text-sm underline">Undo</Confirm></form>
                ) : (
                  <form action={completeEnrolments}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="batch_id" value={id} />
                    <button className="text-sm font-semibold text-brand-600 underline">Mark completed</button></form>
                ) : null}</td>
              </tr>);
          })}</tbody></table>
        {!rows?.length ? <p className="muted p-5">No students in this batch yet. Pick this batch when you enrol a student or record their payment.</p> : null}
      </section>
      {phones ? <section className="card mt-6"><h2 className="mb-2 font-bold text-navy">Phone numbers (for a WhatsApp group)</h2>
        <textarea className="input min-h-16 font-mono text-xs" readOnly value={phones} aria-label="Phone numbers" /></section> : null}
    </>
  );
}
