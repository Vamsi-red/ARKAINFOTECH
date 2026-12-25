import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { Flash, PageTitle, when } from "@/components/app/ui";
import { closeTicket, replyTicket } from "@/app/actions/support";
import { TICKET_STATUS, TICKET_TOPICS } from "@/lib/support";

// One ticket's conversation: for the student who asked, for admins, and for the trainer of the batch a question was sent to.
export default async function Thread({ id, viewer, as, sp }: { id: string; viewer: string; as: "student" | "admin" | "trainer"; sp: { ok?: string; error?: string } }) {
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = createAdminClient();
  const [{ data: t }, { data: msgs }] = await Promise.all([
    db.from("tickets").select("*, profiles!tickets_student_id_fkey(full_name, email, phone), batches(name, trainer_id)").eq("id", id).maybeSingle(),
    db.from("ticket_messages").select("id, body, created_at, author_id, profiles(full_name, role)").eq("ticket_id", id).order("created_at"),
  ]);
  const admin = as === "admin", staff = as !== "student";
  if (!t || (as === "student" && t.student_id !== viewer) || (as === "trainer" && t.batches?.trainer_id !== viewer)) notFound();
  const [label, tone] = TICKET_STATUS[t.status] ?? [t.status, "bg-mist"];
  const back = admin ? "/admin/support" : as === "trainer" ? `/trainer/batches/${t.batch_id}?tab=messages` : "/portal/support";
  return (
    <>
      <p className="mb-2 text-sm"><a className="font-semibold text-brand-600 underline" href={back}>← {admin ? "All tickets" : as === "trainer" ? `${t.batches?.name ?? "Batch"} questions` : "All requests"}</a></p>
      <PageTitle title={t.subject} sub={`${TICKET_TOPICS[t.category as keyof typeof TICKET_TOPICS] ?? t.category} · opened ${when(t.created_at)}`} />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm"><span className={`pill ${tone}`}>{label}</span>
        {staff && t.profiles ? <span>From {admin ? <a className="font-semibold text-navy underline" href={`/admin/students/${t.student_id}`}>{t.profiles.full_name || t.profiles.email}</a> : <b className="text-navy">{t.profiles.full_name || t.profiles.email}</b>}{t.profiles.phone ? ` · ${t.profiles.phone}` : ""}</span> : null}
        {t.batch_id ? <span className="pill bg-mist text-navy">To the trainer of {t.batches?.name ?? "a batch"}</span> : null}</div>
      <ol className="max-w-3xl space-y-3">{(msgs ?? []).map((m) => { const ours = m.author_id !== t.student_id, trainer = m.profiles?.role === "trainer"; return (
        <li key={m.id} className={`card ${ours ? "border-l-4 border-brand" : ""}`}>
          <p className="text-xs font-semibold text-slate-500">{ours ? (m.author_id === viewer ? "You" : staff || trainer ? `${m.profiles?.full_name ?? "Arka"} (${trainer ? "trainer" : "Arka"})` : "Arka team") : staff ? m.profiles?.full_name ?? "Student" : "You"} · {when(m.created_at)}</p>
          <p className="mt-1 whitespace-pre-line text-sm text-slate-800">{m.body}</p></li>); })}</ol>
      <form action={replyTicket} className="card mt-4 max-w-3xl space-y-3"><input type="hidden" name="id" value={t.id} />
        <label className="block"><span className="label">{t.status === "closed" ? "Reply to reopen" : "Your reply"}</span><textarea className="input min-h-28" name="body" required maxLength={4000} /></label>
        <div className="flex flex-wrap gap-3"><button className="btn">Send reply</button></div>
      </form>
      {t.status !== "closed" ? <form action={closeTicket} className="mt-3"><input type="hidden" name="id" value={t.id} />
        <button className="btn-ghost text-sm">{staff ? "Close it" : "My problem is solved: close it"}</button></form> : null}
    </>
  );
}
