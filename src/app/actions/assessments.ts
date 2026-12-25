"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBatchWrite, requireStudent } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail, siteUrl } from "@/lib/email";
import { todayIST } from "@/lib/enquiry-query";
import { accessOpen } from "@/lib/lms-core";
import { niceDay } from "@/lib/hr";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const int = (v: string, lo: number, hi: number) => { const n = Number(v); return v !== "" && Number.isInteger(n) && n >= lo && n <= hi ? n : null; };
const go = (base: string, batch: string, msg: string, kind: "ok" | "error" = "ok", at = ""): never =>
  redirect(`${base}/batches/${batch}?tab=tests${at ? `&open=${at.slice(2)}` : ""}&${kind}=${encodeURIComponent(msg)}${at ? `#${at}` : ""}`);
const GRACE_MS = 60_000; // a minute for slow connections after the time limit

// The test, checked to belong to this batch.
async function testOf(batch: string, id: string) {
  if (!isId(id)) return null;
  const { data } = await createAdminClient().from("assessments").select("*").eq("id", id).eq("batch_id", batch).maybeSingle();
  return data;
}

/* ---------------- trainer / admin ---------------- */
export async function createAssessment(form: FormData) {
  const batch = str(form, "batch_id");
  const { base, profile } = await requireBatchWrite(batch);
  const mode = str(form, "mode") === "offline" ? "offline" : "online";
  const title = str(form, "title").slice(0, 160), due = str(form, "due_on");
  const pass = int(str(form, "pass_percent") || "40", 0, 100), minutes = str(form, "minutes") ? int(str(form, "minutes"), 1, 300) : null;
  const attempts = mode === "online" ? int(str(form, "attempts") || "1", 1, 5) : 1;
  if (attempts === null) go(base, batch, "Attempts should be 1 to 5.", "error");
  const max = mode === "offline" ? int(str(form, "max_marks"), 1, 1000) : null;
  if (title.length < 3) go(base, batch, "Give the test a title.", "error");
  if (pass === null) go(base, batch, "Pass mark should be a % from 0 to 100.", "error");
  if (str(form, "minutes") && minutes === null) go(base, batch, "Time limit should be 1 to 300 minutes.", "error");
  if (mode === "offline" && max === null) go(base, batch, "Enter the total marks for the exam (1 to 1000).", "error");
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) go(base, batch, "Pick a valid date.", "error");
  const { data, error } = await createAdminClient().from("assessments").insert({
    batch_id: batch, title, mode, instructions: str(form, "instructions").slice(0, 4000) || null, due_on: due || null,
    pass_percent: pass!, minutes: mode === "online" ? minutes : null, max_marks: max, attempts: attempts!, created_by: profile.id, module: str(form, "module").slice(0, 120) || null,
  }).select("id").single();
  if (error || !data) go(base, batch, "Could not save the test. Please try again.", "error");
  go(base, batch, mode === "online" ? "Test created. Add questions, then publish it." : "Exam created. Publish it so students see the date; enter marks after.", "ok", `a-${data!.id}`);
}

// Questions can change only while the test is a draft, so nobody's score changes under them.
export async function addQuestion(form: FormData) {
  const batch = str(form, "batch_id"), id = str(form, "assessment_id");
  const { base } = await requireBatchWrite(batch);
  const t = await testOf(batch, id);
  if (!t || t.mode !== "online") go(base, batch, "Test not found.", "error");
  if (t!.published_at) go(base, batch, "Unpublish the test to change its questions.", "error", `a-${id}`);
  const prompt = str(form, "prompt").slice(0, 2000);
  const options = str(form, "type") === "tf" ? ["True", "False"] : str(form, "options").split("\n").map((o) => o.trim().slice(0, 300)).filter(Boolean);
  const answer = int(str(form, "answer"), 1, options.length), marks = int(str(form, "marks") || "1", 1, 20);
  if (!prompt) go(base, batch, "Write the question.", "error", `a-${id}`);
  if (options.length < 2 || options.length > 6) go(base, batch, "Give 2 to 6 options, one per line.", "error", `a-${id}`);
  if (answer === null) go(base, batch, `The correct option should be a number from 1 to ${options.length}.`, "error", `a-${id}`);
  if (marks === null) go(base, batch, "Marks should be 1 to 20.", "error", `a-${id}`);
  const db = createAdminClient();
  const { count } = await db.from("assessment_questions").select("id", { count: "exact", head: true }).eq("assessment_id", id);
  if ((count ?? 0) >= 100) go(base, batch, "A test can have up to 100 questions.", "error", `a-${id}`);
  await db.from("assessment_questions").insert({ assessment_id: id, prompt, options, answer: answer! - 1, marks: marks!, sort_order: count ?? 0, explanation: str(form, "explanation").slice(0, 2000) || null });
  go(base, batch, "Question added.", "ok", `a-${id}`);
}

export async function deleteQuestion(form: FormData) {
  const batch = str(form, "batch_id"), id = str(form, "assessment_id"), q = str(form, "id");
  const { base } = await requireBatchWrite(batch);
  const t = await testOf(batch, id);
  if (!t || t.published_at || !isId(q)) go(base, batch, "Unpublish the test to change its questions.", "error", `a-${id}`);
  await createAdminClient().from("assessment_questions").delete().eq("id", q).eq("assessment_id", id);
  go(base, batch, "Question removed.", "ok", `a-${id}`);
}

export async function publishAssessment(form: FormData) {
  const batch = str(form, "batch_id"), id = str(form, "assessment_id");
  const { base } = await requireBatchWrite(batch);
  const t = await testOf(batch, id);
  if (!t) go(base, batch, "Test not found.", "error");
  const db = createAdminClient();
  if (t!.mode === "online") {
    const { count } = await db.from("assessment_questions").select("id", { count: "exact", head: true }).eq("assessment_id", id);
    if (!count) go(base, batch, "Add at least one question first.", "error", `a-${id}`);
  }
  await db.from("assessments").update({ published_at: new Date().toISOString() }).eq("id", id);
  // tell the batch
  const [{ data: people }, { data: b }] = await Promise.all([
    db.from("enrolments").select("profiles(full_name, email)").eq("batch_id", batch).eq("status", "active"),
    db.from("batches").select("courses(title, slug)").eq("id", batch).maybeSingle(),
  ]);
  const when = t!.due_on ? niceDay(t!.due_on) : null;
  let sent = 0;
  for (const p of people ?? []) {
    if (await sendEmail(p.profiles?.email ?? "", t!.mode === "online" ? `New test: ${t!.title}` : `Exam${when ? ` on ${when}` : ""}: ${t!.title}`, [
      `Hi ${p.profiles?.full_name?.split(" ")[0] || "there"},`,
      t!.mode === "online" ? `A new test is ready for ${b?.courses?.title ?? "your course"}: “${t!.title}”${when ? `. Take it by ${when}` : ""}${t!.minutes ? ` (${t!.minutes} minutes once you start)` : ""}.`
        : `Your ${b?.courses?.title ?? ""} exam “${t!.title}” is ${when ? `on ${when}` : "coming up"}. Your marks will appear in the portal.`,
    ], { label: t!.mode === "online" ? "Take the test" : "Open my course", url: `${siteUrl()}/portal/courses/${b?.courses?.slug ?? ""}#tests` })) sent++;
  }
  revalidatePath("/portal", "layout");
  go(base, batch, `Published.${sent ? ` ${sent} student${sent === 1 ? "" : "s"} told by email.` : ""}`, "ok", `a-${id}`);
}

// Back to draft, only while nobody has a result.
export async function unpublishAssessment(form: FormData) {
  const batch = str(form, "batch_id"), id = str(form, "assessment_id");
  const { base } = await requireBatchWrite(batch);
  const db = createAdminClient();
  const { count } = await db.from("assessment_results").select("id", { count: "exact", head: true }).eq("assessment_id", id);
  if (count) go(base, batch, "Students have already taken it, so it can't go back to draft.", "error", `a-${id}`);
  await db.from("assessments").update({ published_at: null }).eq("id", id).eq("batch_id", batch);
  revalidatePath("/portal", "layout");
  go(base, batch, "Back to draft. Students can't see it.", "ok", `a-${id}`);
}

export async function deleteAssessment(form: FormData) {
  const batch = str(form, "batch_id"), id = str(form, "assessment_id");
  const { base } = await requireBatchWrite(batch);
  if (isId(id)) await createAdminClient().from("assessments").delete().eq("id", id).eq("batch_id", batch);
  revalidatePath("/portal", "layout");
  go(base, batch, "Test deleted.");
}

// Offline exam marks: a box per student; an empty box clears their marks.
export async function saveMarks(form: FormData) {
  const batch = str(form, "batch_id"), id = str(form, "assessment_id");
  const { base, profile } = await requireBatchWrite(batch);
  const t = await testOf(batch, id);
  if (!t || t.mode !== "offline" || !t.max_marks) go(base, batch, "Exam not found.", "error");
  const db = createAdminClient();
  const { data: rows } = await db.from("enrolments").select("student_id").eq("batch_id", batch).eq("status", "active");
  const set: { student_id: string; score: number }[] = [], clear: string[] = [];
  for (const { student_id } of rows ?? []) {
    const v = str(form, `m_${student_id}`);
    if (!v) { clear.push(student_id); continue; }
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > t!.max_marks! || Math.round(n * 10) !== n * 10) go(base, batch, `Marks should be 0 to ${t!.max_marks} (one decimal at most).`, "error", `a-${id}`);
    set.push({ student_id, score: n });
  }
  const now = new Date().toISOString();
  if (set.length) await db.from("assessment_results").upsert(set.map((s) => ({ assessment_id: id, ...s, max_score: t!.max_marks!, marked_by: profile.id, submitted_at: now, updated_at: now })), { onConflict: "assessment_id,student_id" });
  if (clear.length) await db.from("assessment_results").delete().eq("assessment_id", id).in("student_id", clear);
  revalidatePath("/portal", "layout");
  go(base, batch, `Marks saved for ${set.length} student${set.length === 1 ? "" : "s"}.`, "ok", `a-${id}`);
}

/* ---------------- students ---------------- */
// The test, if it's published, online and in one of this student's batches.
async function myTest(studentId: string, id: string) {
  if (!isId(id)) return null;
  const db = createAdminClient();
  const { data: t } = await db.from("assessments").select("*, batches(courses(slug))").eq("id", id).not("published_at", "is", null).eq("mode", "online").maybeSingle();
  if (!t) return null;
  const { data: e } = await db.from("enrolments").select("access_until").eq("batch_id", t.batch_id).eq("student_id", studentId).eq("status", "active").maybeSingle();
  return e && accessOpen(e.access_until, todayIST()) ? t : null;
}
const page = (slug: string | undefined, id: string, q = "") => `/portal/courses/${slug ?? ""}/tests/${id}${q}`;

export async function startTest(form: FormData) {
  const { profile } = await requireStudent("/portal");
  const id = str(form, "assessment_id");
  const t = await myTest(profile.id, id);
  if (!t) redirect("/portal/courses");
  const slug = t!.batches?.courses?.slug;
  if (t!.due_on && t!.due_on < todayIST()) redirect(page(slug, id, "?error=This+test+has+closed."));
  const db = createAdminClient();
  const { data: r } = await db.from("assessment_results").select("id, submitted_at").eq("assessment_id", id).eq("student_id", profile.id).maybeSingle();
  if (r?.submitted_at) { // a retake: its own clock in retake_started_at; the best attempt stays in place until it's beaten
    const { count } = await db.from("assessment_attempts").select("id", { count: "exact", head: true }).eq("assessment_id", id).eq("student_id", profile.id);
    if (1 + (count ?? 0) >= t!.attempts) redirect(page(slug, id, "?error=You+have+used+all+your+attempts."));
    await db.from("assessment_results").update({ retake_started_at: new Date().toISOString() }).eq("id", r.id).is("retake_started_at", null);
    redirect(page(slug, id));
  }
  // starting again keeps the first start time (and its clock)
  await db.from("assessment_results").upsert({ assessment_id: id, student_id: profile.id, started_at: new Date().toISOString() }, { onConflict: "assessment_id,student_id", ignoreDuplicates: true });
  redirect(page(slug, id));
}

export async function submitTest(form: FormData) {
  const { profile } = await requireStudent("/portal");
  const id = str(form, "assessment_id");
  const t = await myTest(profile.id, id);
  if (!t) redirect("/portal/courses");
  const slug = t!.batches?.courses?.slug;
  const db = createAdminClient();
  const [{ data: r }, { data: qs }] = await Promise.all([
    db.from("assessment_results").select("id, started_at, submitted_at, retake_started_at, answers, score, max_score, late").eq("assessment_id", id).eq("student_id", profile.id).maybeSingle(),
    db.from("assessment_questions").select("id, answer, marks").eq("assessment_id", id).order("sort_order").order("id"),
  ]);
  if (!r?.started_at) redirect(page(slug, id));
  const retake = !!r!.submitted_at && !!r!.retake_started_at;
  if (r!.submitted_at && !retake) redirect(page(slug, id, "?error=You+already+submitted+this+test."));
  const answers = (qs ?? []).map((q) => { const v = int(str(form, `q_${q.id}`), 0, 5); return v ?? -1; }); // -1: not answered
  const score = (qs ?? []).reduce((a, q, i) => a + (answers[i] === q.answer ? q.marks : 0), 0);
  const max = (qs ?? []).reduce((a, q) => a + q.marks, 0);
  const started = retake ? r!.retake_started_at! : r!.started_at!;
  const now = Date.now(), late = !!t!.minutes && now > Date.parse(started) + t!.minutes * 60_000 + GRACE_MS, at = new Date(now).toISOString();
  if (!retake) {
    // only the first submit counts (the filter on submitted_at stops a double click from scoring twice)
    await db.from("assessment_results").update({ answers, score, max_score: max, late, submitted_at: at, updated_at: at }).eq("id", r!.id).is("submitted_at", null);
  } else {
    // clearing the retake clock first stops a double click from counting twice; then the better attempt stays in results, the other goes to attempts
    const { data: claimed } = await db.from("assessment_results").update({ retake_started_at: null }).eq("id", r!.id).not("retake_started_at", "is", null).select("id");
    if (!claimed?.length) redirect(page(slug, id, "?error=You+already+submitted+this+attempt."));
    const old = { answers: r!.answers ?? [], score: Number(r!.score ?? 0), max_score: r!.max_score ?? max, late: !!r!.late, started_at: r!.started_at, submitted_at: r!.submitted_at! };
    const mine = { answers, score, max_score: max, late, started_at: started, submitted_at: at };
    const better = score >= old.score;
    await db.from("assessment_attempts").insert({ assessment_id: id, student_id: profile.id, ...(better ? old : mine) });
    if (better) await db.from("assessment_results").update({ ...mine, updated_at: at }).eq("id", r!.id);
  }
  revalidatePath("/portal", "layout");
  redirect(page(slug, id, "?ok=Submitted."));
}
