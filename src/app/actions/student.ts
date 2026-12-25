"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "@/lib/zod-friendly";
import { createClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { DOC_KINDS, type DocKind } from "@/lib/support";
import type { FormState } from "./auth";
import { STATES } from "@/lib/invoices";
import { LESSON_KEY } from "@/lib/lms-core";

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
  const sb = await createClient(); // RLS: only their own ticks
  if (get("done") === "1") await sb.from("lessons_watched").upsert({ student_id: profile.id, course_id: course, lesson }, { onConflict: "student_id,lesson", ignoreDuplicates: true });
  else await sb.from("lessons_watched").delete().eq("student_id", profile.id).eq("lesson", lesson);
  revalidatePath(`/portal/courses/${slug}`, "layout");
  if (key.test(next)) redirect(`/portal/courses/${slug}/watch?v=${next}`); // otherwise the page refreshes in place, so the video keeps playing
}

/* ---------- lesson player: where they are, time spent, bookmarks, notes ---------- */
const isUuid = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const enrolledIn = async (studentId: string, courseId: string) =>
  !!(await createAdminClient().from("enrolments").select("id").eq("course_id", courseId).eq("student_id", studentId).eq("status", "active").maybeSingle()).data;

// A video played to the end counts as watched.
export async function lessonEnded(courseId: string, slug: string, lesson: string) {
  const { profile } = await requireStudent();
  if (!isUuid(courseId) || !LESSON_KEY.test(lesson)) return;
  await (await createClient()).from("lessons_watched").upsert({ student_id: profile.id, course_id: courseId, lesson }, { onConflict: "student_id,lesson", ignoreDuplicates: true });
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
