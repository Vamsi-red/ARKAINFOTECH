"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession, requireStudent, safeNext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { has } from "@/lib/roles";
import { todayIST } from "@/lib/enquiry-query";
import { accessOpen, leitner, lessonsWatchedAll, skillScores, toVtt } from "@/lib/lms-core";
import { ownPlayer } from "@/lib/video";
import { lessonsOf } from "@/lib/lessons";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const go = (to: string, msg: string, kind: "ok" | "error" = "ok"): never => {
  const [path, hash] = to.split("#");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`);
};

// Flashcards and skill-check questions: content editors and admins, and the course's trainers.
async function editor(courseId: string) {
  const { user, profile } = await getSession();
  if (!user || !profile || !isId(courseId)) redirect("/login");
  if (profile.role === "admin" || has(profile, "manager")) return profile;
  const { data: ok } = await (await createClient()).rpc("moderates_course", { c: courseId });
  if (!ok) redirect("/");
  return profile;
}

/* ---------- flashcards ---------- */
export async function addCard(form: FormData) {
  const course = str(form, "course_id"), back = safeNext(str(form, "back"), "/");
  const profile = await editor(course);
  const front = str(form, "front").slice(0, 300), backText = str(form, "back_text").slice(0, 1000);
  if (!front || !backText) go(back, "Write the question and the answer.", "error");
  const { error } = await createAdminClient().from("flashcards").insert({ course_id: course, module: str(form, "module").slice(0, 120) || null, front, back: backText, created_by: profile.id });
  go(back, error ? "Could not save. Please try again." : "Card added. Students see it in revision mode.", error ? "error" : "ok");
}
export async function removeCard(form: FormData) {
  const course = str(form, "course_id"), id = str(form, "id"), back = safeNext(str(form, "back"), "/");
  await editor(course);
  if (isId(id)) await createAdminClient().from("flashcards").delete().eq("id", id).eq("course_id", course);
  go(back, "Card removed.");
}

// A student marks a card "Got it" or "Again"; it comes back on the Leitner schedule. Back to the next card.
export async function reviewCard(form: FormData) {
  const { profile } = await requireStudent("/portal");
  const id = str(form, "id"), slug = str(form, "slug"), got = str(form, "got") === "1", m = str(form, "m"), all = str(form, "all") === "1";
  const path = `/portal/courses/${encodeURIComponent(slug)}/revise`, q = new URLSearchParams({ ...(m ? { m } : {}), ...(all ? { all: "1" } : {}) }).toString(), page = q ? `${path}?${q}` : path;
  if (!isId(id)) redirect(page);
  const db = createAdminClient(), today = todayIST();
  const { data: card } = await db.from("flashcards").select("course_id").eq("id", id).maybeSingle();
  const { data: e } = card ? await db.from("enrolments").select("access_until").eq("course_id", card.course_id).eq("student_id", profile.id).eq("status", "active").maybeSingle() : { data: null };
  if (!e || !accessOpen(e.access_until, today)) redirect(`/portal/courses/${encodeURIComponent(slug)}`);
  const { data: was } = await db.from("flashcard_reviews").select("box").eq("card_id", id).eq("student_id", profile.id).maybeSingle();
  const next = leitner(was?.box ?? null, got, today);
  await db.from("flashcard_reviews").upsert({ card_id: id, student_id: profile.id, ...next, reviewed_at: new Date().toISOString() });
  revalidatePath(path); // same URL again: without this the browser keeps showing the card just answered
  redirect(page);
}

/* ---------- skill check ---------- */
export async function addSkillQuestion(form: FormData) {
  const course = str(form, "course_id"), back = safeNext(str(form, "back"), "/");
  await editor(course);
  const skill = str(form, "skill").slice(0, 80), prompt = str(form, "prompt").slice(0, 500);
  const options = str(form, "options").split("\n").map((o) => o.trim()).filter(Boolean).slice(0, 6), answer = Number(str(form, "answer")) - 1;
  if (!skill || prompt.length < 3) go(back, "Pick a skill and write the question.", "error");
  if (options.length < 2) go(back, "Give 2 to 6 options, one per line.", "error");
  if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) go(back, `The right option should be a number from 1 to ${options.length}.`, "error");
  const { error } = await createAdminClient().from("skill_questions").insert({ course_id: course, skill, prompt, options, answer, sort_order: Number(str(form, "sort_order")) || 0 });
  go(back, error ? "Could not save. Please try again." : "Question added.", error ? "error" : "ok");
}
export async function removeSkillQuestion(form: FormData) {
  const course = str(form, "course_id"), id = str(form, "id"), back = safeNext(str(form, "back"), "/");
  await editor(course);
  if (isId(id)) await createAdminClient().from("skill_questions").delete().eq("id", id).eq("course_id", course);
  go(back, "Question removed.");
}

/* ---------- coding practice problems ---------- */
// A problem for the course (or, from an admin or content editor, for every student) with up to 8 tests. Input and output keep
// their spaces and lines; tests marked sample are shown to students with their answers.
const raw = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").replace(/\r/g, "").replace(/\n+$/, "").slice(0, max);
export async function addPracticeProblem(form: FormData) {
  const course = str(form, "course_id"), back = safeNext(str(form, "back"), "/");
  const profile = await editor(course);
  const everyone = str(form, "everyone") === "1" && (profile.role === "admin" || has(profile, "manager"));
  const title = str(form, "title").slice(0, 120), level = str(form, "level"), topic = str(form, "topic").slice(0, 60) || null, body = raw(form, "body", 5000).trim();
  const tests = Array.from({ length: 8 }, (_, i) => ({ in: raw(form, `t${i}_in`, 10000), out: raw(form, `t${i}_out`, 10000), sample: form.get(`t${i}_sample`) === "on" })).filter((t) => t.out.trim());
  const starter = Object.fromEntries((["python", "javascript"] as const).map((l) => [l, raw(form, `starter_${l}`, 5000)]).filter(([, v]) => v.trim()));
  if (title.length < 3 || body.length < 10) go(back, "Give the problem a title and write what it asks.", "error");
  if (!["easy", "medium", "hard"].includes(level)) go(back, "Pick a level.", "error");
  if (!tests.length) go(back, "Add at least one test with its expected output.", "error");
  const { error } = await createAdminClient().from("practice_problems").insert({ course_id: everyone ? null : course, title, level, topic, body, starter, tests, created_by: profile.id });
  go(back, error ? "Could not save. Please try again." : "Problem added.", error ? "error" : "ok");
}
export async function removePracticeProblem(form: FormData) {
  const course = str(form, "course_id"), id = str(form, "id"), back = safeNext(str(form, "back"), "/");
  const profile = await editor(course);
  if (isId(id)) {
    const q = createAdminClient().from("practice_problems").delete().eq("id", id);
    await (profile.role === "admin" || has(profile, "manager") ? q.or(`course_id.eq.${course},course_id.is.null`) : q.eq("course_id", course));
  }
  go(back, "Problem removed.");
}

// The student takes the check: "before" any time (once), "after" once they've finished (completed, or every lesson watched).
export async function takeSkillCheck(form: FormData) {
  const { profile } = await requireStudent("/portal");
  const slug = str(form, "slug"), kind = str(form, "kind") === "after" ? "after" : "before", page = `/portal/courses/${encodeURIComponent(slug)}/skills`;
  const db = createAdminClient(), today = todayIST();
  const { data: course } = await db.from("courses").select("id").eq("slug", slug).maybeSingle();
  const { data: e } = course ? await db.from("enrolments").select("batch_id, access_until, completed_at").eq("course_id", course.id).eq("student_id", profile.id).eq("status", "active").maybeSingle() : { data: null };
  if (!course || !e || !accessOpen(e.access_until, today)) redirect("/portal");
  if (kind === "after" && !e.completed_at) {
    const [{ keys }, { data: seen }] = await Promise.all([lessonsOf(db, course.id, e.batch_id), db.from("lessons_watched").select("lesson").eq("student_id", profile.id).eq("course_id", course.id)]);
    if (!lessonsWatchedAll(keys, (seen ?? []).map((s) => s.lesson))) go(page, "The final check opens once you've finished the course.", "error");
  }
  const { data: qs } = await db.from("skill_questions").select("id, skill, answer").eq("course_id", course.id);
  if (!qs?.length) go(page, "There's no skill check for this course yet.", "error");
  const picks = Object.fromEntries(qs!.map((q) => [q.id, form.has(`q-${q.id}`) ? Number(str(form, `q-${q.id}`)) : -1]));
  if (Object.values(picks).some((v) => v < 0)) go(page, "Answer every question (pick your best guess).", "error");
  const r = skillScores(qs!, picks);
  const { error } = await db.from("skill_checks").insert({ student_id: profile.id, course_id: course.id, kind, scores: r.scores, right_count: r.right, total: r.total });
  revalidatePath("/portal/progress");
  go(page, error ? (error.code === "23505" ? "You've already taken this check." : "Could not save. Please try again.") : kind === "before" ? "Saved. Come back at the end of the course to see how far you've come." : "Saved. Here's how far you've come.", error ? "error" : "ok");
}

/* ---------- subtitles ---------- */
// Editors and admins for any video; a batch's trainer for their batch's videos. Only videos that play in our own player.
async function captionEditor(id: string) {
  const { user, profile } = await getSession();
  if (!user || !profile) redirect("/login");
  if (!isId(id)) return null;
  const { data: r } = await createAdminClient().from("course_resources").select("kind, url, file_path, batch_id").eq("id", id).maybeSingle();
  if (!r || r.kind !== "video" || !ownPlayer(r)) return null;
  if (profile.role === "admin" || has(profile, "manager")) return profile;
  const { data: ok } = r.batch_id ? await (await createClient()).rpc("trains_batch", { b: r.batch_id }) : { data: false };
  return ok ? profile : null;
}
export async function setCaptions(form: FormData) {
  const id = str(form, "id"), back = safeNext(str(form, "back"), "/"), file = form.get("file");
  const who = await captionEditor(id);
  if (!who) go(back, "Subtitles can't be added to this video.", "error");
  if (!(file instanceof File) || !file.size) go(back, "Pick a .vtt or .srt file.", "error");
  const f = file as File;
  if (f.size > 500_000 || !/\.(vtt|srt)$/i.test(f.name)) go(back, "Subtitles must be a .vtt or .srt file under 500 KB.", "error");
  const vtt = toVtt(await f.text());
  if (!vtt) go(back, "That file has no subtitle timings (lines like 00:00:01,000 --> 00:00:04,000).", "error");
  const { error } = await createAdminClient().from("lesson_captions").upsert({ resource_id: id, vtt: vtt!, updated_by: who!.id, updated_at: new Date().toISOString() });
  go(back, error ? "Could not save. Please try again." : "Subtitles saved. They show in the player (CC button to turn them off).", error ? "error" : "ok");
}
export async function removeCaptions(form: FormData) {
  const id = str(form, "id"), back = safeNext(str(form, "back"), "/");
  if (!(await captionEditor(id))) go(back, "Subtitles can't be changed on this video.", "error");
  await createAdminClient().from("lesson_captions").delete().eq("resource_id", id);
  go(back, "Subtitles removed.");
}
