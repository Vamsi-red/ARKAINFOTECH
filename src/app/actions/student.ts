"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { z } from "@/lib/zod-friendly";
import { createClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { DOC_KINDS, type DocKind } from "@/lib/support";
import type { FormState } from "./auth";
import { STATES } from "@/lib/invoices";
import { LESSON_KEY, RATE_CLASS_DAYS, accessOpen, reached } from "@/lib/lms-core";
import { playedOnly } from "@/lib/lessons";
import { todayIST } from "@/lib/enquiry-query";
import { financePeople, refundedOn } from "@/lib/accounts";
import { notify, tell } from "@/lib/notify";
import { siteUrl } from "@/lib/email";

const schema = z.object({
  full_name: z.string().trim().min(2, "Please enter your full name").max(120),
  phone: z.string().trim().regex(/^[+\d][\d\s-]{5,18}$/, "Please enter a valid phone number"),
});

// Optional details: an empty box clears the value.
const opt = (max: number) => z.string().trim().max(max).transform((v) => v || null);
const more = z.object({
  date_of_birth: z.string().trim().transform((v) => v || null).refine((v) => !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v > "1940-01-01" && v < new Date().toISOString().slice(0, 10)), "Please check your date of birth"),
  city: opt(80), state_code: z.string().trim().transform((v) => v || null).refine((v) => !v || v in STATES, "Please pick your state from the list"), address: opt(300), qualification: opt(80), specialization: opt(80), college: opt(150),
  graduation_year: z.string().trim().transform((v) => (v ? Number(v) : null)).refine((v) => v === null || (Number.isInteger(v) && v >= 1970 && v <= 2040), "Please check your year of passing"),
  linkedin_url: opt(200).refine((v) => !v || /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\//.test(v), "LinkedIn link should start with https://www.linkedin.com/"),
});

// On an error the typed values come back, so the form (which React resets after an action) shows them again.
type ProfileState = (FormState & { values?: Record<string, string> }) | null;
export async function updateProfile(_p: ProfileState, form: FormData): Promise<ProfileState> {
  const { profile } = await requireStudent();
  const values = Object.fromEntries([...form.entries()].filter(([k, v]) => !k.startsWith("$") && typeof v === "string")) as Record<string, string>;
  const parsed = schema.safeParse({ full_name: form.get("full_name"), phone: form.get("phone") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  // the checkout flow posts only name and phone; the profile page posts the rest too
  const extra = form.has("city") ? more.safeParse(Object.fromEntries([...Object.keys(more.shape)].map((k) => [k, String(form.get(k) ?? "")]))) : null;
  if (extra && !extra.success) return { error: extra.error.issues[0].message, values };
  const sb = await createClient();
  const { error } = await sb.from("profiles").update({ ...parsed.data, ...(extra?.data ?? {}) }).eq("id", profile.id);
  if (error) return { error: "Could not save. Please try again.", values };
  revalidatePath("/portal", "layout");
  const next = String(form.get("next") ?? "");
  if (/^\/checkout\/[a-z0-9-]+(\?[\w=&%-]*)?$/.test(next)) redirect(next);
  return { ok: "Saved." };
}

export async function changePassword(_p: FormState, form: FormData): Promise<FormState> {
  await requireStudent();
  const password = String(form.get("password") ?? "");
  if (password.length < 8) return { error: "Password must be at least 8 characters." };
  if (password !== form.get("confirm")) return { error: "Passwords do not match." };
  const sb = await createClient();
  const { error } = await sb.auth.updateUser({ password });
  return error ? { error: error.message } : { ok: "Password updated." };
}

// Checkout asks for a phone right on the page (Google sign-ups have none), then reloads checkout.
export async function addPhoneAndContinue(form: FormData) {
  const { profile } = await requireStudent();
  const back = String(form.get("back") ?? "");
  const to = /^\/checkout\/[a-z0-9-]+(\?[\w=&%-]*)?$/.test(back) ? back : "/portal";
  const phone = schema.shape.phone.safeParse(form.get("phone"));
  if (!phone.success) redirect(`${to}${to.includes("?") ? "&" : "?"}phone_error=1`);
  const sb = await createClient();
  await sb.from("profiles").update({ phone: phone.data }).eq("id", profile.id);
  revalidatePath("/portal", "layout");
  redirect(to);
}

/* ---------------- documents ---------------- */
// The file is already in storage (the uploader puts it under students/<their id>/); this records it.
export async function addDocument(form: FormData) {
  const { profile } = await requireStudent();
  const kind = String(form.get("kind") ?? ""), path = String(form.get("file_path") ?? "");
  const fail = (m: string) => redirect(`/portal/profile?error=${encodeURIComponent(m)}#documents`);
  if (!(kind in DOC_KINDS)) fail("Pick what the document is.");
  if (!new RegExp(`^students/${profile.id}/[^/]+$`).test(path)) fail("Upload the file first.");
  const { error } = await createAdminClient().from("student_documents").insert({ student_id: profile.id, kind: kind as DocKind, file_path: path });
  if (error) fail("Could not save the document. Please try again.");
  revalidatePath("/portal/profile");
  redirect("/portal/profile?ok=Document+added.#documents");
}

// Students can take back a document until it's verified.
export async function deleteDocument(form: FormData) {
  const { profile } = await requireStudent();
  const db = createAdminClient();
  const { data: d } = await db.from("student_documents").select("id, file_path, verified_at").eq("id", String(form.get("id") ?? "")).eq("student_id", profile.id).maybeSingle();
  if (!d || d.verified_at) redirect("/portal/profile?error=That+document+can%27t+be+removed.#documents");
  await db.from("student_documents").delete().eq("id", d!.id);
  await db.storage.from("student-files").remove([d!.file_path]);
  revalidatePath("/portal/profile");
  redirect("/portal/profile?ok=Document+removed.#documents");
}

// Tick a lesson as watched (or take the tick back), then stay on it or go to the next one.
export async function watchLesson(form: FormData) {
  const { profile } = await requireStudent();
  const get = (k: string) => String(form.get(k) ?? "");
  const course = get("course_id"), lesson = get("lesson"), next = get("next"), slug = get("slug");
  const key = /^(s-)?[0-9a-f-]{36}$/;
  if (!/^[0-9a-f-]{36}$/.test(course) || !key.test(lesson) || !/^[a-z0-9-]+$/.test(slug)) redirect("/portal/courses");
  const sb = await createClient(); // RLS: only their own ticks (taking one back)
  if (get("done") === "1") {
    // a video that reports where it is counts only once played to the end (lessonEnded), so only other lessons are ticked by hand
    if ((await enrolledIn(profile.id, course)) && !(await playedOnly(sb, lesson)))
      await createAdminClient().from("lessons_watched").upsert({ student_id: profile.id, course_id: course, lesson }, { onConflict: "student_id,lesson", ignoreDuplicates: true });
  }
  else await sb.from("lessons_watched").delete().eq("student_id", profile.id).eq("lesson", lesson);
  revalidatePath(`/portal/courses/${slug}`, "layout");
  if (key.test(next)) redirect(`/portal/courses/${slug}/watch?v=${next}`); // otherwise the page refreshes in place, so the video keeps playing
}

/* ---------- lesson player: where they are, time spent, bookmarks, notes ---------- */
const isUuid = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const enrolledIn = async (studentId: string, courseId: string) => {
  const { data } = await createAdminClient().from("enrolments").select("access_until").eq("course_id", courseId).eq("student_id", studentId).eq("status", "active").maybeSingle();
  return !!data && accessOpen(data.access_until, todayIST());
};

// A video played to the end counts as watched.
// The player sends how far they've watched and the video's length: it counts only if the server agrees they got to the end.
export async function lessonEnded(courseId: string, slug: string, lesson: string, furthest = 0, duration = 0) {
  const { profile } = await requireStudent();
  if (!isUuid(courseId) || !LESSON_KEY.test(lesson) || !(await enrolledIn(profile.id, courseId))) return;
  const db = createAdminClient();
  const { data: cur } = await db.from("lesson_progress").select("furthest, at").eq("student_id", profile.id).eq("lesson", lesson).maybeSingle();
  const far = reached(cur, furthest);
  if (cur && far > cur.furthest) await db.from("lesson_progress").update({ furthest: far }).eq("student_id", profile.id).eq("lesson", lesson);
  // ponytail: the length comes from the player; a student who fakes it in the browser's developer tools can still get past this
  if (Number(duration) > 0 && far < Number(duration) - 15) return; // skipped to the end: not watched
  await db.from("lessons_watched").upsert({ student_id: profile.id, course_id: courseId, lesson }, { onConflict: "student_id,lesson", ignoreDuplicates: true });
  revalidatePath(`/portal/courses/${/^[a-z0-9-]+$/.test(slug) ? slug : ""}`, "layout");
}

export async function bookmarkLesson(form: FormData) {
  const { profile } = await requireStudent();
  const get = (k: string) => String(form.get(k) ?? "");
  const course = get("course_id"), lesson = get("lesson"), slug = get("slug");
  if (isUuid(course) && LESSON_KEY.test(lesson) && (await enrolledIn(profile.id, course)))
    await createAdminClient().from("lesson_progress").upsert({ student_id: profile.id, course_id: course, lesson, bookmarked: get("on") === "1" }, { onConflict: "student_id,lesson" });
  revalidatePath(`/portal/courses/${/^[a-z0-9-]+$/.test(slug) ? slug : ""}`, "layout"); // refreshed in place: the video keeps playing
}

export async function addNote(form: FormData) {
  await requireStudent();
  const get = (k: string) => String(form.get(k) ?? "").trim();
  const course = get("course_id"), lesson = get("lesson"), slug = get("slug"), body = get("body").slice(0, 2000), at = Number(get("at_second"));
  if (!isUuid(course) || !LESSON_KEY.test(lesson)) redirect("/portal/courses");
  if (body) await (await createClient()).from("lesson_notes").insert({ course_id: course, lesson, body, at_second: get("at_second") !== "" && Number.isInteger(at) && at >= 0 && at <= 86400 ? at : null }); // RLS: their own, in a course they're in
  revalidatePath(`/portal/courses/${/^[a-z0-9-]+$/.test(slug) ? slug : ""}`, "layout"); // refreshed in place: the video keeps playing
}

export async function deleteNote(form: FormData) {
  const { profile } = await requireStudent();
  const get = (k: string) => String(form.get(k) ?? "");
  if (isUuid(get("id"))) await (await createClient()).from("lesson_notes").delete().eq("id", get("id")).eq("student_id", profile.id);
  const back = get("back");
  if (back.startsWith("/portal/courses/") && !back.includes("//")) redirect(back);
  revalidatePath(`/portal/courses/${/^[a-z0-9-]+$/.test(get("slug")) ? get("slug") : ""}`, "layout");
}

// Leaderboard: a student can keep themselves off their batch's board (they still see their own place).
export async function setLeaderboard(form: FormData) {
  const back = form.get("back") === "/portal/leaderboard" ? "/portal/leaderboard" : "/portal/progress";
  const { profile } = await requireStudent(back);
  const hide = String(form.get("hide")) === "1";
  await createAdminClient().from("profiles").update({ hide_leaderboard: hide }).eq("id", profile.id);
  revalidatePath(back);
  redirect(`${back}?ok=${encodeURIComponent(hide ? "Done: others won't see you on the leaderboard." : "You're on the leaderboard again.")}`);
}

// A student asks for money back on one of their payments, with a reason (and an amount, or everything still refundable).
// Accounts accepts or declines it on Accounts → Refunds; one open request per payment.
export async function askRefund(form: FormData) {
  const { profile } = await requireStudent("/portal/payments");
  const pid = String(form.get("payment_id") ?? ""), reason = String(form.get("reason") ?? "").trim().slice(0, 500), raw = String(form.get("amount") ?? "").replace(/[₹,\s]/g, "");
  const back = (msg: string, kind = "error") => redirect(`/portal/payments?${kind}=${encodeURIComponent(msg)}#p-${pid}`);
  if (!isUuid(pid)) redirect("/portal/payments");
  if (reason.length < 10) back("Tell us why in a sentence or two.");
  const db = createAdminClient();
  const { data: p } = await db.from("payments").select("id, amount, status, receipt_no").eq("id", pid).eq("student_id", profile.id).maybeSingle();
  if (!p || p.status !== "paid") back("Only a paid payment can be refunded.");
  const done = await refundedOn(pid), left = p!.amount - done.paid - done.pending;
  const amount = raw ? Math.round(Number(raw) * 100) : left;
  if (left <= 0) back("Everything on this payment is already refunded or on its way.");
  if (!(amount >= 100) || amount > left) back(`Enter an amount up to ₹${(left / 100).toLocaleString("en-IN")}.`);
  const { error } = await db.from("refunds").insert({ payment_id: pid, amount, reason, status: "requested", requested_by: profile.id });
  if (error) back(error.code === "23505" ? "You've already asked for a refund on this payment." : "Could not send. Please try again.");
  const to = await financePeople();
  if (to.length) await tell(to, `Refund request: ₹${(amount / 100).toLocaleString("en-IN")} from ${profile.full_name || profile.email}`, [`Receipt ARKA-${p!.receipt_no}. Reason: ${reason}`], { label: "Decide", url: `${siteUrl()}/accounts/refunds#requests` });
  revalidatePath("/portal/payments");
  back("Sent. Accounts will look at it and you'll hear back by email and in your notifications.", "ok");
}

export async function readAllNotes() {
  const { profile } = await requireStudent("/portal/notifications");
  await (await createClient()).from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", profile.id).is("read_at", null); // RLS: only their own
  redirect("/portal/notifications?ok=" + encodeURIComponent("All marked as read."));
}

// Light, dark or follow the device: a cookie on this device, read by the portal layout.
export async function setTheme(form: FormData) {
  await requireStudent("/portal/profile");
  const t = String(form.get("theme") ?? "");
  (await cookies()).set("theme", ["dark", "auto"].includes(t) ? t : "light", { path: "/", maxAge: 31536000, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
  redirect("/portal/profile?ok=" + encodeURIComponent("Appearance saved.") + "#appearance");
}

// Push on this device (Notifications → Phone notifications). Saved server-side only; one row per browser.
export async function savePush(sub: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }) {
  const { profile } = await requireStudent("/portal/notifications");
  const endpoint = String(sub?.endpoint ?? ""), p256dh = String(sub?.keys?.p256dh ?? ""), auth = String(sub?.keys?.auth ?? "");
  if (!/^https:\/\/\S+$/.test(endpoint) || endpoint.length > 1000 || !p256dh || p256dh.length > 200 || !auth || auth.length > 100) return false;
  const { error } = await createAdminClient().from("push_subscriptions").upsert({ endpoint, user_id: profile.id, p256dh, auth }, { onConflict: "endpoint" });
  return !error;
}
export async function removePush(endpoint: string) {
  const { profile } = await requireStudent("/portal/notifications");
  await createAdminClient().from("push_subscriptions").delete().eq("endpoint", String(endpoint).slice(0, 1000)).eq("user_id", profile.id);
  return true;
}

// My plan: the date a student wants to finish a course by (blank or Clear removes it).
export async function setTarget(form: FormData) {
  const { profile } = await requireStudent("/portal/plan");
  const id = String(form.get("id") ?? ""), day = String(form.get("target_on") ?? ""), clear = form.get("clear") === "1", today = todayIST();
  const back = (msg: string, kind = "ok") => redirect(`/portal/plan?${kind}=${encodeURIComponent(msg)}`);
  if (!isUuid(id)) back("Course not found.", "error");
  if (!clear && day && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day <= today || day > new Date(Date.parse(today) + 730 * 864e5).toISOString().slice(0, 10))) back("Pick a date after today, within 2 years.", "error");
  await createAdminClient().from("enrolments").update({ target_on: clear || !day ? null : day }).eq("id", id).eq("student_id", profile.id);
  back(clear || !day ? "Goal cleared." : "Goal saved. Here's your weekly plan.");
}

// Live classes: tell the trainer before a class that you can't make it (or take it back), and rate a class after it.
// Only for classes in a batch you're in (with access) that weren't cancelled.
async function myClass(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const sb = await createClient();
  const { data: s } = await sb.from("class_sessions").select("id, batch_id, starts_at, title, cancelled_at, batches(trainer_id)").eq("id", id).maybeSingle();
  if (!s || s.cancelled_at) return null;
  const { data: inIt } = await sb.rpc("in_batch", { b: s.batch_id });
  return inIt ? s : null;
}
function toClasses(kind: "ok" | "error", msg: string, id?: string): never {
  revalidatePath("/portal/classes");
  redirect(`/portal/classes?${kind}=${encodeURIComponent(msg)}${id ? `#c-${id}` : ""}`);
}

export async function cantMakeIt(form: FormData) {
  const { profile } = await requireStudent("/portal/classes");
  const id = String(form.get("session_id") ?? ""), reason = String(form.get("reason") ?? "").trim().slice(0, 300);
  const s = await myClass(id);
  if (!s || s.starts_at <= new Date().toISOString()) toClasses("error", "You can tell your trainer only before the class starts.");
  if (reason.length < 2) toClasses("error", "Please say why in a few words.", id);
  await createAdminClient().from("class_absences").upsert({ session_id: id, student_id: profile.id, reason, created_at: new Date().toISOString() });
  const trainer = s.batches?.trainer_id;
  if (trainer) {
    const on = new Date(s.starts_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    await notify([{ user_id: trainer, title: `${profile.full_name || "A student"} can't make the class on ${on}`, body: reason, url: `/trainer/batches/${s.batch_id}?tab=classes`, key: `away:${id}:${profile.id}` }]);
  }
  toClasses("ok", "Done: your trainer knows you can't make it.", id);
}

export async function undoCantMakeIt(form: FormData) {
  const { profile } = await requireStudent("/portal/classes");
  const id = String(form.get("session_id") ?? "");
  const s = await myClass(id);
  if (!s || s.starts_at <= new Date().toISOString()) toClasses("error", "The class has already started.");
  await createAdminClient().from("class_absences").delete().eq("session_id", id).eq("student_id", profile.id);
  toClasses("ok", "Done: you're down as coming.", id);
}

export async function rateClass(form: FormData) {
  const { profile } = await requireStudent("/portal/classes");
  const id = String(form.get("session_id") ?? ""), rating = Number(form.get("rating"));
  const comment = String(form.get("comment") ?? "").trim().slice(0, 1000) || null;
  const s = await myClass(id), started = s ? Date.parse(s.starts_at) : NaN;
  if (!s || started > Date.now() || Date.now() - started > RATE_CLASS_DAYS * 864e5) toClasses("error", "This class can't be rated now.");
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) toClasses("error", "Pick a rating from 1 to 5.", id);
  const db = createAdminClient();
  const { data: a } = await db.from("attendance").select("present").eq("session_id", id).eq("student_id", profile.id).maybeSingle();
  if (a && !a.present) toClasses("error", "You were marked absent for this class.", id);
  await db.from("class_feedback").upsert({ session_id: id, student_id: profile.id, rating, comment, created_at: new Date().toISOString() });
  toClasses("ok", "Thanks for rating the class.", id);
}

// Batch change: a student asks to move to another batch of their course (or to be put in one, when they have none).
// One open request per course; an admin approves or declines it on Batches. Admins get a bell and an email.
export async function askBatchChange(form: FormData) {
  const { profile } = await requireStudent("/portal/courses");
  const slug = String(form.get("slug") ?? ""), to = String(form.get("to_batch") ?? ""), reason = String(form.get("reason") ?? "").trim().slice(0, 500);
  if (!/^[a-z0-9-]+$/.test(slug)) redirect("/portal/courses");
  const here = `/portal/courses/${slug}`;
  const fail = (m: string): never => { revalidatePath(here); redirect(`${here}?error=${encodeURIComponent(m)}#batch-change`); };
  const db = createAdminClient(), today = todayIST();
  const { data: e } = await db.from("enrolments").select("id, batch_id, course_id, access_until, courses!inner(slug, title)").eq("student_id", profile.id).eq("status", "active").eq("courses.slug", slug).maybeSingle();
  if (!e || !accessOpen(e.access_until, today)) return fail("You can't change batch on this course.");
  if (!/^[0-9a-f-]{36}$/.test(to) || to === e.batch_id) return fail("Pick the batch you'd like to move to.");
  if (reason.length < 2) return fail("Please say why in a few words.");
  const { data: b } = await db.from("batches").select("id, name, starts_on, ends_on, seats, published, course_id").eq("id", to).maybeSingle();
  if (!b || b.course_id !== e.course_id || !b.published || (b.ends_on && b.ends_on < today)) return fail("That batch isn't open for this course.");
  const { data: taken } = await db.rpc("seats_taken", { b: to });
  if (b.seats && (taken ?? 0) >= b.seats) return fail("That batch is full. Pick another one.");
  const { error } = await db.from("batch_requests").insert({ enrolment_id: e.id, student_id: profile.id, from_batch: e.batch_id, to_batch: to, reason });
  if (error) return fail(error.code === "23505" ? "You already have a batch change waiting for this course." : "Could not send it. Please try again.");
  const { data: admins } = await db.from("profiles").select("id, email").eq("role", "admin").eq("is_demo", false);
  if (admins?.length) await tell(admins, `Batch change request: ${profile.full_name || profile.email}`,
    [`${profile.full_name || profile.email} asks to move to ${b.name} (${e.courses.title}).`, `Reason: ${reason}`], { label: "Review it", url: `${siteUrl()}/admin/batches#requests` });
  revalidatePath(here);
  redirect(`${here}?ok=${encodeURIComponent("Sent. We'll let you know once the Arka team decides.")}#batch-change`);
}

export async function withdrawBatchChange(form: FormData) {
  const { profile } = await requireStudent("/portal/courses");
  const id = String(form.get("id") ?? ""), slug = String(form.get("slug") ?? "");
  if (/^[0-9a-f-]{36}$/.test(id)) await createAdminClient().from("batch_requests").update({ status: "withdrawn" }).eq("id", id).eq("student_id", profile.id).eq("status", "pending");
  const here = /^[a-z0-9-]+$/.test(slug) ? `/portal/courses/${slug}` : "/portal/courses";
  revalidatePath(here);
  redirect(`${here}?ok=${encodeURIComponent("Request withdrawn.")}#batch-change`);
}

// "Delete my account": the admins get a bell and email, and delete it from the student's page (or reply first, for
// example about a refund due). Asking again replaces the reason.
export async function requestDeletion(form: FormData) {
  const { profile } = await requireStudent();
  if (form.get("sure") !== "on") redirect("/portal/profile?error=" + encodeURIComponent("Tick the box to confirm.") + "#your-data");
  const reason = String(form.get("reason") ?? "").trim().slice(0, 1000) || null;
  const db = createAdminClient();
  await db.from("profiles").update({ delete_requested_at: new Date().toISOString(), delete_reason: reason }).eq("id", profile.id);
  const { data: admins } = await db.from("profiles").select("id, email").eq("role", "admin").eq("is_demo", false);
  if (admins?.length) await tell(admins, `${profile.full_name || profile.email} asked to delete their account`,
    [reason ? `Their reason: ${reason}` : "They didn't give a reason.", "Check for anything due (a refund, an unpaid balance), then delete their data from their page, or decline with a note."],
    { label: "Open their page", url: `${siteUrl()}/admin/students/${profile.id}#delete-request` });
  revalidatePath("/portal/profile");
  redirect("/portal/profile?ok=" + encodeURIComponent("Request sent. We'll email you once your account is deleted.") + "#your-data");
}
export async function cancelDeletion() {
  const { profile } = await requireStudent();
  await createAdminClient().from("profiles").update({ delete_requested_at: null, delete_reason: null }).eq("id", profile.id);
  revalidatePath("/portal/profile");
  redirect("/portal/profile?ok=" + encodeURIComponent("Request cancelled. Your account stays.") + "#your-data");
}
