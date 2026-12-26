import { createAdminClient } from "@/lib/supabase/admin";
import { DOC_KINDS } from "@/lib/support";
import { paise, when } from "@/components/app/ui";

type Ev = { at: string; text: string; href?: string };
const day = (d: string) => `${d}T12:00:00+05:30`;

// Everything that happened to one student, newest first. Attendance stays in the progress line: one row per class would drown the rest.
export default async function Timeline({ id, joined }: { id: string; joined: string }) {
  const db = createAdminClient();
  const [{ data: leads }, { data: enrols }, { data: moves }, { data: pays }, { data: refunds }, { data: subs }, { data: tests }, { data: tickets }, { data: docs }, { data: reviews }] = await Promise.all([
    db.from("enquiries").select("id, created_at, course_label, source").eq("student_id", id),
    db.from("enrolments").select("created_at, completed_at, certificate_code, source, courses(title)").eq("student_id", id),
    db.from("batch_moves").select("at, from:batches!batch_moves_from_batch_fkey(name), to:batches!batch_moves_to_batch_fkey(name), by:profiles!batch_moves_moved_by_fkey(full_name)").eq("student_id", id),
    db.from("payments").select("id, paid_at, amount, receipt_no, courses(title)").eq("student_id", id).not("paid_at", "is", null),
    db.from("refunds").select("created_at, paid_on, amount, status, payments!inner(student_id)").eq("payments.student_id", id),
    db.from("submissions").select("submitted_at, reviewed_at, status, assignments(title, batch_id)").eq("student_id", id),
    db.from("assessment_results").select("submitted_at, updated_at, score, max_score, assessments(title, mode, batch_id)").eq("student_id", id).not("score", "is", null),
    db.from("tickets").select("id, created_at, subject").eq("student_id", id),
    db.from("student_documents").select("created_at, verified_at, kind").eq("student_id", id),
    db.from("testimonials").select("created_at, rating, courses(title)").eq("student_id", id),
  ]);
  const doc = (k: string) => DOC_KINDS[k as keyof typeof DOC_KINDS] ?? k;
  const ev: Ev[] = [{ at: joined, text: "Signed up" }];
  for (const l of leads ?? []) ev.push({ at: l.created_at, text: `Enquired${l.course_label ? ` about ${l.course_label}` : ""}${l.source ? ` (${l.source})` : ""}`, href: `/admin/enquiries/${l.id}` });
  for (const e of enrols ?? []) {
    ev.push({ at: e.created_at, text: `Enrolled in ${e.courses?.title}${e.source === "manual" ? " (added by the team)" : ""}` });
    if (e.completed_at) ev.push({ at: e.completed_at, text: `Completed ${e.courses?.title}${e.certificate_code ? ` · certificate ${e.certificate_code}` : ""}` });
  }
  for (const m of moves ?? []) {
    const by = m.by?.full_name ? ` by ${m.by.full_name}` : "";
    ev.push({ at: m.at, text: m.from && m.to ? `Moved from ${m.from.name} to ${m.to.name}${by}` : m.to ? `Put into batch ${m.to.name}${by}` : m.from ? `Taken out of batch ${m.from.name}${by}` : `Batch changed${by}` });
  }
  for (const p of pays ?? []) ev.push({ at: p.paid_at!, text: `Paid ${paise(p.amount)} for ${p.courses?.title}${p.receipt_no ? ` · ARKA-${p.receipt_no}` : ""}`, href: `/receipt/${p.id}` });
  for (const r of refunds ?? []) {
    ev.push({ at: r.created_at, text: `Refund of ${paise(r.amount)} requested${r.status === "cancelled" ? " (cancelled)" : ""}` });
    if (r.paid_on) ev.push({ at: day(r.paid_on), text: `Refund of ${paise(r.amount)} paid` });
  }
  for (const s of subs ?? []) {
    const t = `“${s.assignments?.title}”`, href = `/admin/batches/${s.assignments?.batch_id}?tab=assignments`;
    ev.push({ at: s.submitted_at, text: `Sent assignment ${t}`, href });
    if (s.reviewed_at && s.status !== "submitted") ev.push({ at: s.reviewed_at, text: `Assignment ${t} ${s.status === "approved" ? "approved" : "sent back for changes"}`, href });
  }
  for (const r of tests ?? []) {
    const a = r.assessments, score = `${Number(r.score)}/${r.max_score} (${Math.round((Number(r.score) / (r.max_score || 1)) * 100)}%)`;
    ev.push({ at: (a?.mode === "online" && r.submitted_at) || r.updated_at, text: a?.mode === "online" ? `Took test “${a.title}”: ${score}` : `Marks for “${a?.title}”: ${score}`, href: `/admin/batches/${a?.batch_id}?tab=tests` });
  }
  for (const t of tickets ?? []) ev.push({ at: t.created_at, text: `Asked for help: “${t.subject}”`, href: `/admin/support/${t.id}` });
  for (const d of docs ?? []) {
    ev.push({ at: d.created_at, text: `Uploaded ${doc(d.kind)}` });
    if (d.verified_at) ev.push({ at: d.verified_at, text: `${doc(d.kind)} verified` });
  }
  for (const r of reviews ?? []) ev.push({ at: r.created_at, text: `Reviewed ${r.courses?.title ?? "a course"}${r.rating ? ` (${r.rating}/5)` : ""}` });
  ev.sort((a, b) => +new Date(b.at) - +new Date(a.at));
  return (
    <section id="timeline" className="card mt-6 scroll-mt-6"><h2 className="mb-3 font-bold text-navy">Timeline</h2>
      <ol className="space-y-2 border-l-2 border-line pl-4 text-sm">{ev.map((e, i) => (
        <li key={i} className="relative"><span className="absolute top-1.5 -left-[21px] size-2 rounded-full bg-brand-600" aria-hidden="true" />
          <span className="text-slate-500">{when(e.at)}</span> · {e.href ? <a className="text-navy underline-offset-4 hover:underline" href={e.href}>{e.text}</a> : e.text}</li>))}</ol>
    </section>
  );
}
