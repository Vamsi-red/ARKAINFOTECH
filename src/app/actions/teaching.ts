"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBatchWrite, requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail, siteUrl } from "@/lib/email";
import { notify } from "@/lib/notify";
import { todayIST } from "@/lib/enquiry-query";
import { START_EARLY_MIN } from "@/lib/classes";
import { createMeeting, deleteMeeting, startUrl, zoomOn } from "@/lib/zoom";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const https = (v: string) => (v && /^https:\/\/\S+$/.test(v) ? v.slice(0, 500) : null);
const go = (base: string, batch: string, tab: string, msg: string, kind = "ok"): never => redirect(`${base}/batches/${batch}?tab=${tab}&${kind}=${encodeURIComponent(msg)}`);

/* ---------- classes ---------- */
// One class, or the same weekday/time repeated weekly.
export async function addSessions(form: FormData) {
  const batch = str(form, "batch_id");
  const { base } = await requireBatchWrite(batch);
  const date = str(form, "date"), time = str(form, "time"), repeat = Math.min(Math.max(Number(str(form, "repeat")) || 1, 1), 26);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) go(base, batch, "classes", "Pick the date and start time.", "error");
  const first = Date.parse(`${date}T${time}:00+05:30`);
  const minutes = Math.min(Math.max(Number(str(form, "minutes")) || 90, 15), 480), title = str(form, "title").slice(0, 160), meet = https(str(form, "meet_url"));
  if (str(form, "meet_url") && !meet) go(base, batch, "classes", "The class link must start with https://", "error");
  const rows = Array.from({ length: repeat }, (_, i) => ({ batch_id: batch, starts_at: new Date(first + i * 7 * 864e5).toISOString(), minutes, title: repeat > 1 && title ? `${title} ${i + 1}` : title, meet_url: meet, zoom_id: null as string | null }));
  // no link given and Zoom is set up: a meeting for each class
  const db = createAdminClient(); let zoomNote = "";
  if (!meet && zoomOn() && form.get("zoom") === "on") {
    const { data: b } = await db.from("batches").select("name, courses(title)").eq("id", batch).maybeSingle();
    try { for (const r of rows) { const m = await createMeeting(`${b?.courses?.title ?? b?.name}: ${r.title || "Class"}`, r.starts_at, minutes); r.meet_url = m.joinUrl; r.zoom_id = m.id; } }
    catch (e) { zoomNote = ` Zoom meetings couldn't all be made (${(e as Error).message}): use Make a Zoom meeting on the rest.`; }
  }
  const { error } = await db.from("class_sessions").insert(rows); // requireBatchWrite checked the batch
  if (error) { for (const r of rows) if (r.zoom_id) await deleteMeeting(r.zoom_id); go(base, batch, "classes", error.message, "error"); }
  revalidatePath(`${base}/batches/${batch}`);
  go(base, batch, "classes", `${rows.length} class${rows.length === 1 ? "" : "es"} added${rows.every((r) => r.zoom_id) && rows[0].zoom_id ? " with Zoom meetings" : ""}.${zoomNote}`, zoomNote ? "error" : "ok");
}
// A Zoom meeting for a class that has no link yet.
export async function zoomForClass(form: FormData) {
  const batch = str(form, "batch_id"), id = str(form, "id");
  const { base } = await requireBatchWrite(batch);
  if (!zoomOn()) go(base, batch, "classes", "Zoom isn't set up.", "error");
  const db = createAdminClient();
  const { data: s } = isId(id) ? await db.from("class_sessions").select("id, starts_at, minutes, title, meet_url, zoom_id, cancelled_at, batches(name, courses(title))").eq("id", id).eq("batch_id", batch).maybeSingle() : { data: null };
  if (!s || s.cancelled_at || s.meet_url || s.zoom_id || Date.parse(s.starts_at) + s.minutes * 60000 < Date.now()) return go(base, batch, "classes", "Only an upcoming class with no link can get a Zoom meeting.", "error");
  let m: { id: string; joinUrl: string };
  try { m = await createMeeting(`${s.batches?.courses?.title ?? s.batches?.name}: ${s.title || "Class"}`, s.starts_at, s.minutes); } catch (e) { return go(base, batch, "classes", (e as Error).message, "error"); }
  const { data: saved } = await db.from("class_sessions").update({ meet_url: m.joinUrl, zoom_id: m.id }).eq("id", id).is("meet_url", null).select("id");
  if (!saved?.length) { await deleteMeeting(m.id); go(base, batch, "classes", "The class got a link meanwhile.", "error"); }
  revalidatePath(`${base}/batches/${batch}`);
  go(base, batch, "classes", "Zoom meeting made: students see Join class.");
}
export async function updateSession(form: FormData) {
  const batch = str(form, "batch_id"), id = str(form, "id");
  const { base } = await requireBatchWrite(batch);
  if (!isId(id)) go(base, batch, "classes", "Unknown class", "error");
  const meet = str(form, "meet_url"), rec = str(form, "recording_url");
  if ((meet && !https(meet)) || (rec && !https(rec))) go(base, batch, "classes", "Links must start with https://", "error");
  const sb = await createClient();
  const { data: was } = await sb.from("class_sessions").select("meet_url, zoom_id").eq("id", id).eq("batch_id", batch).maybeSingle();
  const { error } = await sb.from("class_sessions").update({ title: str(form, "title").slice(0, 160), meet_url: https(meet), recording_url: https(rec), notes: str(form, "notes").slice(0, 2000) || null }).eq("id", id).eq("batch_id", batch);
  if (error) go(base, batch, "classes", error.message, "error");
  if (was?.zoom_id && https(meet) !== was.meet_url) { // the Zoom link was replaced or removed: that meeting goes
    await createAdminClient().from("class_sessions").update({ zoom_id: null }).eq("id", id);
    await deleteMeeting(was.zoom_id);
  }
  go(base, batch, "classes", "Class saved.");
}
export async function deleteSession(form: FormData) {
  const batch = str(form, "batch_id"), id = str(form, "id");
  const { base } = await requireBatchWrite(batch);
  if (isId(id)) {
    const { data: gone } = await (await createClient()).from("class_sessions").delete().eq("id", id).eq("batch_id", batch).select("zoom_id");
    if (gone?.[0]?.zoom_id) await deleteMeeting(gone[0].zoom_id);
  }
  go(base, batch, "classes", "Class removed.");
}
// Ticked boxes = present; every student on the roster gets a row so "absent" is recorded too.
export async function saveAttendance(form: FormData) {
  const batch = str(form, "batch_id"), session = str(form, "session_id");
  const { base, profile } = await requireBatchWrite(batch);
  const sb = await createClient();
  const { data: s } = await sb.from("class_sessions").select("id, cancelled_at").eq("id", session).eq("batch_id", batch).maybeSingle();
  if (!s) go(base, batch, "classes", "Unknown class", "error");
  if (s!.cancelled_at) go(base, batch, "classes", "This class was cancelled.", "error");
  const roster = form.getAll("roster").map(String).filter(isId), present = new Set(form.getAll("present").map(String));
  const { error } = await sb.from("attendance").upsert(roster.map((sid) => ({ session_id: session, student_id: sid, present: present.has(sid), marked_by: profile.id, marked_at: new Date().toISOString() })));
  if (error) go(base, batch, "classes", error.message, "error");
  revalidatePath(`${base}/batches/${batch}`);
  go(base, batch, "classes", `Attendance saved: ${present.size} of ${roster.length} present.`);
}

// The trainer's check-in for a class: records when they started it (the first press only), then opens the class link.
// Works from 30 minutes before the start until the class ends.
export async function startClass(form: FormData) {
  const batch = str(form, "batch_id"), id = str(form, "id");
  const { base } = await requireBatchWrite(batch);
  const sb = await createClient();
  const { data: s } = isId(id) ? await sb.from("class_sessions").select("id, starts_at, minutes, meet_url, zoom_id, started_at, cancelled_at").eq("id", id).eq("batch_id", batch).maybeSingle() : { data: null };
  if (!s) go(base, batch, "classes", "Unknown class", "error");
  const now = Date.now(), start = Date.parse(s!.starts_at);
  if (s!.cancelled_at) go(base, batch, "classes", "This class was cancelled.", "error");
  if (now < start - START_EARLY_MIN * 60000) go(base, batch, "classes", `You can start it from ${START_EARLY_MIN} minutes before the class.`, "error");
  if (now > start + s!.minutes * 60000 && !s!.started_at) go(base, batch, "classes", "This class is over. Take attendance instead.", "error");
  if (!s!.started_at) await sb.from("class_sessions").update({ started_at: new Date(now).toISOString() }).eq("id", id).is("started_at", null);
  revalidatePath(`${base}/batches/${batch}`);
  const host = s!.zoom_id ? await startUrl(s!.zoom_id) : null; // Zoom: open it as the host
  if (host) redirect(host);
  if (s!.meet_url) redirect(s!.meet_url);
  go(base, batch, "classes", "Class started. Take attendance at the end.");
}

// Cancel a class that hasn't started, with a reason; the batch's students get a bell and an email.
export async function cancelClass(form: FormData) {
  const batch = str(form, "batch_id"), id = str(form, "id"), reason = str(form, "reason").slice(0, 300);
  const { base } = await requireBatchWrite(batch);
  if (!reason) go(base, batch, "classes", "Say why it's cancelled: students see it.", "error");
  const sb = await createClient();
  const { data: s } = isId(id) ? await sb.from("class_sessions").select("id, starts_at, minutes, title, zoom_id, started_at, cancelled_at").eq("id", id).eq("batch_id", batch).maybeSingle() : { data: null };
  if (!s) go(base, batch, "classes", "Unknown class", "error");
  if (s!.cancelled_at || s!.started_at || Date.parse(s!.starts_at) + s!.minutes * 60000 < Date.now()) go(base, batch, "classes", "Only a class that hasn't started or ended can be cancelled.", "error");
  const { error } = await sb.from("class_sessions").update({ cancelled_at: new Date().toISOString(), cancel_reason: reason }).eq("id", id);
  if (error) go(base, batch, "classes", error.message, "error");
  const db = createAdminClient();
  if (s!.zoom_id) { await db.from("class_sessions").update({ zoom_id: null }).eq("id", id); await deleteMeeting(s!.zoom_id); }
  const [{ data: b }, { data: kids }] = await Promise.all([
    db.from("batches").select("name, courses(title, slug)").eq("id", batch).single(),
    db.from("enrolments").select("student_id, profiles(full_name, email)").eq("batch_id", batch).eq("status", "active"),
  ]);
  const at = new Date(s!.starts_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const title = `Class cancelled: ${at}`, url = `/portal/courses/${b?.courses?.slug ?? ""}`;
  await notify((kids ?? []).map((k) => ({ user_id: k.student_id, title, body: `${s!.title || "Class"} (${b?.name}): ${reason}`, url })));
  for (const k of kids ?? []) await sendEmail(k.profiles?.email ?? "", `${title} (${b?.courses?.title ?? b?.name})`,
    [`Hi ${k.profiles?.full_name?.split(" ")[0] || "there"},`, `Your class “${s!.title || "Class"}” on ${at} (IST) in ${b?.name} is cancelled.`, `Reason: ${reason}`], { label: "Open my course", url: `${siteUrl()}${url}` });
  revalidatePath(`${base}/batches/${batch}`);
  go(base, batch, "classes", `Class cancelled; ${kids?.length ?? 0} student${kids?.length === 1 ? "" : "s"} told.`);
}

/* ---------- batch announcements ---------- */
// The trainer (or an admin) posts to this batch: on the students' dashboard until the end date, with a bell and an email.
export async function postBatchAnnouncement(form: FormData) {
  const batch = str(form, "batch_id");
  const { base, profile } = await requireBatchWrite(batch);
  const title = str(form, "title").slice(0, 150), body = str(form, "body").slice(0, 4000), until = str(form, "until") || null;
  if (title.length < 3) go(base, batch, "messages", "Add a title.", "error");
  if (!body) go(base, batch, "messages", "Write the announcement.", "error");
  if (until && (!/^\d{4}-\d{2}-\d{2}$/.test(until) || until < todayIST())) go(base, batch, "messages", "The end date can't be in the past.", "error");
  const db = createAdminClient();
  const { error } = await db.from("announcements").insert({ title, body, until, audience: "batch", batch_id: batch, created_by: profile.id });
  if (error) go(base, batch, "messages", error.message, "error");
  const [{ data: b }, { data: kids }] = await Promise.all([
    db.from("batches").select("name, courses(title, slug)").eq("id", batch).single(),
    db.from("enrolments").select("student_id, profiles(full_name, email)").eq("batch_id", batch).eq("status", "active"),
  ]);
  await notify((kids ?? []).map((k) => ({ user_id: k.student_id, title: `${b?.name}: ${title}`, body: body.slice(0, 300), url: "/portal" })));
  for (const k of kids ?? []) await sendEmail(k.profiles?.email ?? "", `${title} (${b?.courses?.title ?? b?.name})`,
    [`Hi ${k.profiles?.full_name?.split(" ")[0] || "there"},`, `${profile.full_name || "Your trainer"} posted to your batch ${b?.name}:`, body], { label: "Open the student portal", url: `${siteUrl()}/portal` });
  revalidatePath(`${base}/batches/${batch}`); revalidatePath("/portal");
  go(base, batch, "messages", `Posted; ${kids?.length ?? 0} student${kids?.length === 1 ? "" : "s"} told.`);
}
export async function deleteBatchAnnouncement(form: FormData) {
  const batch = str(form, "batch_id"), id = str(form, "id");
  const { base } = await requireBatchWrite(batch);
  if (isId(id)) await createAdminClient().from("announcements").delete().eq("id", id).eq("batch_id", batch);
  revalidatePath("/portal");
  go(base, batch, "messages", "Announcement removed.");
}

/* ---------- materials (this batch only) ---------- */
export async function addMaterial(form: FormData) {
  const batch = str(form, "batch_id");
  const { base } = await requireBatchWrite(batch);
  const sb = await createClient();
  const { data: b } = await sb.from("batches").select("course_id").eq("id", batch).single();
  const title = str(form, "title").slice(0, 160), url = https(str(form, "url")), body = str(form, "body").slice(0, 4000);
  if (!title || (!url && !body)) go(base, batch, "materials", "Give it a title and a link (https://…) or a note.", "error");
  const sid = str(form, "session_id");
  const { data: cls } = isId(sid) ? await sb.from("class_sessions").select("id").eq("id", sid).eq("batch_id", batch).maybeSingle() : { data: null }; // only a class of this batch
  const { error } = await sb.from("course_resources").insert({ course_id: b!.course_id, batch_id: batch, title, kind: url ? (/youtu|vimeo|drive\.google.*video|\.mp4/i.test(url) ? "video" : "link") : "note", url, body: body || null, summary: str(form, "summary").slice(0, 3000) || null, module: str(form, "module").slice(0, 120) || null, session_id: cls?.id ?? null, sort_order: 0 });
  if (error) go(base, batch, "materials", error.message, "error");
  go(base, batch, "materials", "Material added. Students in this batch can see it now.");
}
export async function deleteMaterial(form: FormData) {
  const batch = str(form, "batch_id"), id = str(form, "id");
  const { base } = await requireBatchWrite(batch);
  if (isId(id)) await (await createClient()).from("course_resources").delete().eq("id", id).eq("batch_id", batch);
  go(base, batch, "materials", "Material removed.");
}

/* ---------- assignments ---------- */
export async function addAssignment(form: FormData) {
  const batch = str(form, "batch_id");
  const { base } = await requireBatchWrite(batch);
  const title = str(form, "title").slice(0, 160), due = str(form, "due_on");
  if (!title) go(base, batch, "assignments", "Give the assignment a title.", "error");
  const { error } = await (await createClient()).from("assignments").insert({ batch_id: batch, title, instructions: str(form, "instructions").slice(0, 4000), due_on: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null });
  if (error) go(base, batch, "assignments", error.message, "error");
  go(base, batch, "assignments", "Assignment added. Students see it in their course page.");
}
export async function deleteAssignment(form: FormData) {
  const batch = str(form, "batch_id"), id = str(form, "id");
  const { base } = await requireBatchWrite(batch);
  if (isId(id)) await (await createClient()).from("assignments").delete().eq("id", id).eq("batch_id", batch);
  go(base, batch, "assignments", "Assignment deleted.");
}
export async function reviewSubmission(form: FormData) {
  const batch = str(form, "batch_id"), id = str(form, "id");
  const { base, profile } = await requireBatchWrite(batch);
  const status = (["approved", "reviewing"] as const).find((v) => v === str(form, "status")) ?? "changes";
  const db = createAdminClient();
  const { data: sub } = await db.from("submissions").select("id, student_id, assignments!inner(batch_id, title), profiles!submissions_student_id_fkey(full_name, email)").eq("id", id).eq("assignments.batch_id", batch).maybeSingle();
  if (!sub) go(base, batch, "assignments", "Submission not found.", "error");
  const feedback = str(form, "feedback").slice(0, 2000) || null;
  await db.from("submissions").update({ status, feedback, grade: str(form, "grade").slice(0, 20) || null, reviewed_by: profile.id, reviewed_at: new Date().toISOString() }).eq("id", id);
  if (status === "reviewing") go(base, batch, "assignments", "Marked under review. The student sees it.");
  const { data: c } = await db.from("batches").select("courses(slug)").eq("id", batch).single();
  await notify([{ user_id: sub!.student_id, title: `${status === "approved" ? "✓ Approved" : "Needs improvement"}: ${sub!.assignments.title}`, body: feedback, url: c?.courses?.slug ? `/portal/courses/${c.courses.slug}#assignments` : "/portal" }]);
  await sendEmail(sub!.profiles?.email ?? "", `${status === "approved" ? "Approved" : "Needs improvement"}: ${sub!.assignments.title}`, [
    `Hi ${sub!.profiles?.full_name || "there"},`, status === "approved" ? `Your work on “${sub!.assignments.title}” was approved. Well done!` : `Your trainer asked for some changes on “${sub!.assignments.title}”.`,
    ...(feedback ? [`Feedback: ${feedback}`] : []),
  ], { label: "Open my course", url: `${siteUrl()}/portal` });
  go(base, batch, "assignments", status === "approved" ? "Approved." : "Marked as needs improvement. The student is emailed.");
}

/* ---------- students ---------- */
// Student submits (or resubmits) a link to their work, e.g. a GitHub repo.
export async function submitWork(form: FormData) {
  const { profile } = await requireStudent("/portal");
  const id = str(form, "assignment_id"), back = str(form, "back").startsWith("/portal/courses/") ? str(form, "back") : "/portal";
  const url = https(str(form, "url")), file = str(form, "file_path");
  if (str(form, "url") && !url) redirect(`${back}?error=${encodeURIComponent("Links start with https:// (e.g. your GitHub repo).")}#assignments`);
  if (file && (!file.startsWith(`${profile.id}/${id}/`) || file.includes(".."))) redirect(`${back}?error=${encodeURIComponent("Upload the file again.")}#assignments`);
  const sb = await createClient();
  const { data: a } = await sb.from("assignments").select("id, batch_id, title").eq("id", id).maybeSingle(); // RLS: only their batch
  if (!a) redirect(`${back}?error=${encodeURIComponent("That assignment isn't in your batch.")}#assignments`);
  const db = createAdminClient();
  const { data: cur } = await db.from("submissions").select("status, file_path").eq("assignment_id", id).eq("student_id", profile.id).maybeSingle();
  if (cur?.status === "approved") redirect(`${back}?error=${encodeURIComponent("This one is already approved.")}#assignments`);
  const file_path = file || cur?.file_path || null; // no new file: keep the one sent before
  if (!url && !file_path) redirect(`${back}?error=${encodeURIComponent("Add a link to your work or upload a file (wait for “Uploaded”).")}#assignments`);
  await db.from("submissions").upsert({ assignment_id: id, student_id: profile.id, url, file_path, note: str(form, "note").slice(0, 1000) || null, status: "submitted", submitted_at: new Date().toISOString() }, { onConflict: "assignment_id,student_id" });
  if (file && cur?.file_path && cur.file_path !== file) await db.storage.from("submission-files").remove([cur.file_path]);
  revalidatePath(back);
  redirect(`${back}?ok=${encodeURIComponent("Submitted. Your trainer will review it.")}#assignments`);
}

/* ---------- batch group link ---------- */
export async function saveGroupLink(form: FormData) {
  const batch = str(form, "batch_id");
  const { base } = await requireBatchWrite(batch);
  const raw = str(form, "group_url"), url = https(raw);
  if (raw && !url) go(base, batch, "students", "The group link must start with https://", "error");
  await createAdminClient().from("batches").update({ group_url: url }).eq("id", batch); // trainers can't edit batches otherwise
  go(base, batch, "students", url ? "Group link saved. Students see it on their course page." : "Group link removed.");
}
