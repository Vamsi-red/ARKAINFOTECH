"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession, requireAdmin, requireStudent } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { adminInbox, sendEmail, siteUrl } from "@/lib/email";
import { notify, tell } from "@/lib/notify";
import { todayIST } from "@/lib/enquiry-query";
import { TICKET_TOPICS, type TicketTopic } from "@/lib/support";
import { has } from "@/lib/roles";
import { LESSON_KEY, accessOpen, clock, ownPath } from "@/lib/lms-core";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const go = (to: string, msg: string, kind: "ok" | "error" = "ok"): never => redirect(`${to}${to.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);

// Admins hear about new tickets and student replies: in their bell, plus the admin inbox by email.
async function tellAdmins(title: string, body: string, ticketId: string) {
  const { data } = await createAdminClient().from("profiles").select("id").eq("role", "admin").eq("is_demo", false);
  await notify((data ?? []).map((p) => ({ user_id: p.id, title, body, url: `/admin/support/${ticketId}` })));
  await sendEmail(adminInbox(), title, [body], { label: "Open the ticket", url: `${siteUrl()}/admin/support/${ticketId}` });
}

// A question to a batch's trainer: they hear about it (bell and email) and answer from the batch page.
async function tellTrainer(batchId: string, title: string, body: string, ticketId: string) {
  const { data: b } = await createAdminClient().from("batches").select("profiles!batches_trainer_id_fkey(id, email, role)").eq("id", batchId).maybeSingle();
  const t = b?.profiles;
  if (t) await tell(t, title, [body], { label: "Answer it", url: `${siteUrl()}${t.role === "admin" ? "/admin/support" : "/trainer/questions"}/${ticketId}` });
}
// Who may act on a ticket: the student who asked, admins, and the trainer of the batch it was sent to.
async function ticketFor(id: string) {
  const { profile } = await getSession();
  if (!profile || !isId(id)) redirect("/login");
  const db = createAdminClient();
  const { data: t } = await db.from("tickets").select("id, subject, student_id, batch_id, profiles!tickets_student_id_fkey(full_name, email), batches(trainer_id)").eq("id", id).maybeSingle();
  const admin = profile!.role === "admin", mine = t?.student_id === profile!.id, trainer = !admin && has(profile, "trainer") && !!t?.batches && t.batches.trainer_id === profile!.id;
  if (!t || (!admin && !mine && !trainer)) redirect(admin ? "/admin/support" : has(profile, "trainer") ? "/trainer" : "/portal/support");
  const back = mine && !admin ? `/portal/support/${id}` : trainer ? `/trainer/questions/${id}` : `/admin/support/${id}`;
  return { db, profile: profile!, t: t!, mine: mine && !admin, back };
}

/* ---------------- tickets ---------------- */
// to = a batch id sends it to that batch's trainer (the student must be in the batch); anything else goes to the Arka team.
export async function openTicket(form: FormData) {
  const { profile } = await requireStudent("/portal/support");
  const subject = str(form, "subject").slice(0, 150), category = str(form, "category"), body = str(form, "body").slice(0, 4000), to = str(form, "to");
  const back = "/portal/support";
  if (subject.length < 3) go(back, "Add a short subject.", "error");
  if (!(category in TICKET_TOPICS)) go(back, "Pick what it's about.", "error");
  if (!body) go(back, "Tell us what you need.", "error");
  const db = createAdminClient();
  let batchId: string | null = null;
  if (isId(to)) {
    const { data: e } = await db.from("enrolments").select("batch_id, batches(trainer_id)").eq("student_id", profile.id).eq("batch_id", to).eq("status", "active").maybeSingle();
    if (!e?.batches?.trainer_id) go(back, "That batch has no trainer yet: send it to the Arka team.", "error");
    batchId = to;
  }
  const { data: t, error } = await db.from("tickets").insert({ student_id: profile.id, subject, category: category as TicketTopic, batch_id: batchId }).select("id").single();
  if (error || !t) go(back, "Could not send. Please try again.", "error");
  await db.from("ticket_messages").insert({ ticket_id: t!.id, author_id: profile.id, body });
  const who = profile.full_name || profile.email;
  if (batchId) await tellTrainer(batchId, `Question: ${subject}`, `${who}: ${body.slice(0, 250)}`, t!.id);
  else await tellAdmins(`Support: ${subject}`, `${who}: ${body.slice(0, 250)}`, t!.id);
  revalidatePath(back);
  go(`${back}/${t!.id}`, batchId ? "Sent to your trainer. You'll get their reply here and by email." : "Sent. We'll reply here and by email.");
}

// A doubt about a lesson, from under the video: to their batch's trainer (the Arka team if there's none), with the lesson,
// the second in the video and an optional screenshot. The thread links back to that moment.
export async function askDoubt(form: FormData) {
  const { profile } = await requireStudent("/portal/courses");
  const courseId = str(form, "course_id"), slug = str(form, "slug"), lesson = str(form, "lesson"), body = str(form, "body").slice(0, 4000), file = str(form, "file_path");
  const sec = /^\d+$/.test(str(form, "at_second")) ? Math.min(86400, Number(str(form, "at_second"))) : null;
  const back = `/portal/courses/${slug}/watch?v=${lesson}`;
  if (!isId(courseId) || !LESSON_KEY.test(lesson) || !/^[a-z0-9-]+$/.test(slug)) redirect("/portal/courses");
  if (!body) go(back, "Write your doubt first.", "error");
  if (file && !ownPath(file, profile.id)) go(back, "Upload the screenshot again.", "error");
  const db = createAdminClient();
  const { data: e } = await db.from("enrolments").select("batch_id, access_until, batches(trainer_id)").eq("student_id", profile.id).eq("course_id", courseId).eq("status", "active").maybeSingle();
  if (!e || !accessOpen(e.access_until, todayIST())) redirect(`/portal/courses/${slug}`);
  const { data: l } = lesson.startsWith("s-") ? await db.from("class_sessions").select("title").eq("id", lesson.slice(2)).maybeSingle()
    : await db.from("course_resources").select("title").eq("id", lesson).eq("course_id", courseId).maybeSingle();
  const batchId = e!.batches?.trainer_id ? e!.batch_id : null;
  const subject = `Doubt: ${l?.title || "Class recording"}${sec !== null ? ` at ${clock(sec)}` : ""}`.slice(0, 150);
  const { data: t, error } = await db.from("tickets").insert({ student_id: profile.id, subject, category: "course", batch_id: batchId, course_id: courseId, lesson, at_second: sec }).select("id").single();
  if (error || !t) go(back, "Could not send. Please try again.", "error");
  await db.from("ticket_messages").insert({ ticket_id: t!.id, author_id: profile.id, body, file_path: file || null });
  const who = profile.full_name || profile.email;
  if (batchId) await tellTrainer(batchId, subject, `${who}: ${body.slice(0, 250)}`, t!.id);
  else await tellAdmins(`Support: ${subject}`, `${who}: ${body.slice(0, 250)}`, t!.id);
  revalidatePath("/portal/support");
  go(`/portal/support/${t!.id}`, batchId ? "Sent to your trainer. You'll get their reply here, in your notifications and by email." : "Sent to the Arka team. You'll get the reply here, in your notifications and by email.");
}

// Either side replies. A student's reply (re)opens the ticket; an admin's marks it answered and emails the student.
export async function replyTicket(form: FormData) {
  const id = str(form, "id"), body = str(form, "body").slice(0, 4000), file = str(form, "file_path");
  const { db, profile, t, mine, back } = await ticketFor(id);
  if (!body) go(back, "Write a reply first.", "error");
  if (file && !ownPath(file, profile.id)) go(back, "Upload the file again.", "error");
  await db.from("ticket_messages").insert({ ticket_id: id, author_id: profile.id, body, file_path: file || null });
  await db.from("tickets").update({ status: mine ? "open" : "answered", updated_at: new Date().toISOString() }).eq("id", id);
  const who = profile.full_name || profile.email;
  if (mine && t.batch_id) await tellTrainer(t.batch_id, `Reply: ${t.subject}`, `${who}: ${body.slice(0, 250)}`, id);
  else if (mine) await tellAdmins(`Support reply: ${t.subject}`, `${who}: ${body.slice(0, 250)}`, id);
  else {
    await notify([{ user_id: t.student_id, title: `${t.batch_id ? `${profile.full_name || "Your trainer"} replied` : "Arka replied"}: ${t.subject}`, body: body.slice(0, 300), url: `/portal/support/${id}` }]);
    await sendEmail(t.profiles?.email ?? "", `Re: ${t.subject}`, [`Hi ${t.profiles?.full_name?.split(" ")[0] || "there"},`, `${t.batch_id ? `${profile.full_name || "Your trainer"} replied to your question` : "Arka replied to your support request"}:`, body],
    { label: "Open the conversation", url: `${siteUrl()}/portal/support/${id}` });
  }
  revalidatePath(back);
  go(back, "Reply sent.");
}

export async function closeTicket(form: FormData) {
  const id = str(form, "id");
  const { db, back } = await ticketFor(id);
  await db.from("tickets").update({ status: "closed", updated_at: new Date().toISOString() }).eq("id", id);
  revalidatePath(back);
  go(back, "Marked as resolved. Reply any time to reopen it.");
}

/* ---------------- announcements ---------------- */
export async function postAnnouncement(form: FormData) {
  const { profile } = await requireAdmin();
  const back = "/admin/announcements";
  const title = str(form, "title").slice(0, 150), body = str(form, "body").slice(0, 4000), until = str(form, "until") || null;
  const [audience, target] = str(form, "to").split(":") as ["students" | "course" | "batch", string | undefined];
  if (title.length < 3) go(back, "Add a title.", "error");
  if (!body) go(back, "Write the announcement.", "error");
  if (!["students", "course", "batch"].includes(audience) || (audience !== "students" && !isId(target ?? ""))) go(back, "Pick who it's for.", "error");
  if (until && (!/^\d{4}-\d{2}-\d{2}$/.test(until) || until < todayIST())) go(back, "The end date can't be in the past.", "error");
  const { error } = await createAdminClient().from("announcements").insert({
    title, body, until, audience, created_by: profile.id, course_id: audience === "course" ? target! : null, batch_id: audience === "batch" ? target! : null });
  if (error) go(back, "Could not post. Please try again.", "error");
  revalidatePath(back); revalidatePath("/portal");
  go(back, "Posted. Students see it on their dashboard.");
}

export async function deleteAnnouncement(form: FormData) {
  await requireAdmin();
  const id = str(form, "id");
  if (isId(id)) await createAdminClient().from("announcements").delete().eq("id", id);
  revalidatePath("/admin/announcements"); revalidatePath("/portal");
  go("/admin/announcements", "Removed.");
}

/* ---------------- documents (admin) ---------------- */
export async function verifyDocument(form: FormData) {
  const { profile } = await requireAdmin();
  const id = str(form, "id"), student = str(form, "student_id"), undo = str(form, "undo") === "1";
  if (!isId(id) || !isId(student)) redirect("/admin/students");
  await createAdminClient().from("student_documents").update(undo ? { verified_at: null, verified_by: null } : { verified_at: new Date().toISOString(), verified_by: profile.id })
    .eq("id", id).eq("student_id", student);
  revalidatePath(`/admin/students/${student}`);
  go(`/admin/students/${student}`, undo ? "Marked as not verified." : "Document verified.");
}
