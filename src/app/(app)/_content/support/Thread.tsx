import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { Flash, PageTitle, when } from "@/components/app/ui";
import Uploader from "@/components/app/Uploader";
import { closeTicket, replyTicket } from "@/app/actions/support";
import { TICKET_STATUS, TICKET_TOPICS } from "@/lib/support";
import { clock } from "@/lib/lms-core";

const fileName = (p: string) => p.split("/").at(-1)!.replace(/^\d+-/, "");

// One ticket's conversation: for the student who asked, for admins, and for the trainer of the batch a question was sent to.
// A doubt from a lesson shows which lesson and when in the video; screenshots open through short-lived links.
export default async function Thread({ id, viewer, as, sp }: { id: string; viewer: string; as: "student" | "admin" | "trainer"; sp: { ok?: string; error?: string } }) {
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = createAdminClient();
  const [{ data: t }, { data: msgs }] = await Promise.all([
    db.from("tickets").select("*, profiles!tickets_student_id_fkey(full_name, email, phone), batches(name, trainer_id), courses(title, slug)").eq("id", id).maybeSingle(),
    db.from("ticket_messages").select("id, body, file_path, created_at, author_id, profiles(full_name, role)").eq("ticket_id", id).order("created_at"),
  ]);
  const admin = as === "admin", staff = as !== "student";
  if (!t || (as === "student" && t.student_id !== viewer) || (as === "trainer" && t.batches?.trainer_id !== viewer)) notFound();
  const [label, tone] = TICKET_STATUS[t.status] ?? [t.status, "bg-mist"];
  const back = admin ? "/admin/support" : as === "trainer" ? `/trainer/batches/${t.batch_id}?tab=messages` : "/portal/support";
  // access to the ticket was checked above, so the service key may sign its files
  const files = (msgs ?? []).filter((m) => m.file_path).map((m) => m.file_path!);
  const signed = files.length ? (await db.storage.from("ticket-files").createSignedUrls(files, 3600)).data ?? [] : [];
  const { data: lesson } = t.lesson ? (t.lesson.startsWith("s-") ? await db.from("class_sessions").select("title").eq("id", t.lesson.slice(2)).maybeSingle()
    : await db.from("course_resources").select("title").eq("id", t.lesson).maybeSingle()) : { data: null };
  const at = t.at_second !== null ? ` at ${clock(t.at_second)}` : "";
  return (
    <>
      <p className="mb-2 text-sm"><a className="font-semibold text-brand-600 underline" href={back}>← {admin ? "All tickets" : as === "trainer" ? `${t.batches?.name ?? "Batch"} questions` : "All requests"}</a></p>
      <PageTitle title={t.subject} sub={`${TICKET_TOPICS[t.category as keyof typeof TICKET_TOPICS] ?? t.category} · opened ${when(t.created_at)}`} />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm"><span className={`pill ${tone}`}>{label}</span>
        {staff && t.profiles ? <span>From {admin ? <a className="font-semibold text-navy underline" href={`/admin/students/${t.student_id}`}>{t.profiles.full_name || t.profiles.email}</a> : <b className="text-navy">{t.profiles.full_name || t.profiles.email}</b>}{t.profiles.phone ? ` · ${t.profiles.phone}` : ""}</span> : null}
        {t.batch_id ? <span className="pill bg-mist text-navy">To the trainer of {t.batches?.name ?? "a batch"}</span> : null}</div>
      {t.lesson && t.courses ? <p className="mb-4 max-w-3xl rounded-lg bg-sky-50 px-4 py-3 text-sm text-navy">About the lesson <b>{lesson?.title ?? "a class recording"}</b>{at} in {t.courses.title}.
        {as === "student" ? <> <a className="font-semibold underline" href={`/portal/courses/${t.courses.slug}/watch?v=${t.lesson}${t.at_second !== null ? `&t=${t.at_second}` : ""}`}>Open the lesson{at} ▶</a></> : null}</p> : null}
      <ol className="max-w-3xl space-y-3">{(msgs ?? []).map((m) => { const ours = m.author_id !== t.student_id, trainer = m.profiles?.role === "trainer"; const url = m.file_path ? signed.find((s) => s.path === m.file_path)?.signedUrl : null; return (
        <li key={m.id} className={`card ${ours ? "border-l-4 border-brand" : ""}`}>
          <p className="text-xs font-semibold text-slate-500">{ours ? (m.author_id === viewer ? "You" : staff || trainer ? `${m.profiles?.full_name ?? "Arka"} (${trainer ? "trainer" : "Arka"})` : "Arka team") : staff ? m.profiles?.full_name ?? "Student" : "You"} · {when(m.created_at)}</p>
          <p className="mt-1 whitespace-pre-line text-sm text-slate-800">{m.body}</p>
          {m.file_path ? (url ? <a className="mt-2 inline-block" href={url} target="_blank" rel="noopener">{/\.(png|jpe?g|webp|gif)$/i.test(m.file_path)
            ? <img src={url} alt={`Attachment: ${fileName(m.file_path)}`} className="max-h-72 rounded-lg ring-1 ring-line" /> : <span className="text-sm font-semibold text-brand-600 underline">📎 {fileName(m.file_path)}</span>}</a>
            : <p className="mt-2 text-xs text-slate-500">📎 {fileName(m.file_path)} (couldn&apos;t open it)</p>) : null}</li>); })}</ol>
      <form action={replyTicket} className="card mt-4 max-w-3xl space-y-3"><input type="hidden" name="id" value={t.id} />
        <label className="block"><span className="label">{t.status === "closed" ? "Reply to reopen" : "Your reply"}</span><textarea className="input min-h-28" name="body" required maxLength={4000} /></label>
        <Uploader bucket="ticket-files" folder={viewer} name="file_path" accept="image/*,.pdf,.txt,.log,.zip" label="Screenshot or file (optional, up to 10 MB)" />
        <div className="flex flex-wrap gap-3"><button className="btn">Send reply</button></div>
      </form>
      {t.status !== "closed" ? <form action={closeTicket} className="mt-3"><input type="hidden" name="id" value={t.id} />
        <button className="btn-ghost text-sm">{staff ? "Mark as resolved" : "My question is answered: mark as resolved"}</button></form> : null}
    </>
  );
}
