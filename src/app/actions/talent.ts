"use server";
// HR: hiring (candidates, interviews, offers) and performance (reviews, improvement plans, recognition).
// HR writes with its own session (RLS: is_hr), so the history names them. Interviewers, employees and reviewers write their part
// through the service key after the checks here, with recorded_by naming them.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { meFor, requireHr, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { siteUrl } from "@/lib/email";
import { notify, tell } from "@/lib/notify";
import { GIVABLE_ROLES, teamAccountFor, type GivableRole } from "@/lib/team-account";
import { ROLE_LABEL } from "@/lib/org";
import { isDay, istStamp, MODES, niceDay, SOURCES, STAFF_ROLES, STAGES, type Stage } from "@/lib/hr";
import { has, roleOrAdmin } from "@/lib/roles";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const go = (to: string, msg: string, kind: "ok" | "error" = "ok"): never => {
  const [path, hash] = to.split("#");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`);
};
const refresh = (...paths: string[]) => { for (const p of ["/hr", "/hr/hiring", "/hr/reviews", ...paths]) revalidatePath(p); for (const p of ["/sales/me", "/trainer/me", "/manager/me", "/hr/me", "/accounts/me", "/placement-cell/me", "/operations/me"]) revalidatePath(p); };
const rating = (f: FormData, k: string) => { const n = Number(str(f, k)); return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null; };
const hiringFile = (v: string) => (/^hiring\/[^/]+$/.test(v) ? v : null);
async function hrPeople() {
  const { data } = await createAdminClient().from("profiles").select("id, email, role, extra_roles").or(roleOrAdmin("hr")).eq("is_demo", false);
  const hr = (data ?? []).filter((p) => has(p, "hr"));
  return hr.length ? hr : (data ?? []).filter((p) => p.role === "admin");
}
async function staffMember(id: string) {
  if (!isId(id)) return null;
  const { data } = await createAdminClient().from("profiles").select("id, email, full_name, role, reports_to").eq("id", id).in("role", [...STAFF_ROLES]).eq("is_demo", false).maybeSingle();
  return data;
}

/* ---------------- hiring ---------------- */
export async function saveCandidate(form: FormData) {
  const { user } = await requireHr();
  const id = str(form, "id"), back = isId(id) ? `/hr/hiring/${id}` : "/hr/hiring#add";
  const row = {
    full_name: str(form, "full_name").slice(0, 80), phone: str(form, "phone").slice(0, 20) || null, email: str(form, "email").toLowerCase().slice(0, 120) || null,
    role: str(form, "role").slice(0, 80), source: str(form, "source") as keyof typeof SOURCES, note: str(form, "note").slice(0, 1000) || null,
  };
  if (!row.full_name || !row.role) go(back, "Add their name and the role they're applying for.", "error");
  if (!(row.source in SOURCES)) go(back, "Pick where they came from.", "error");
  if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) go(back, "That email doesn't look right.", "error");
  if (row.phone && !/^\+?[0-9][0-9\s()-]{5,19}$/.test(row.phone)) go(back, "Phone numbers: digits, with spaces, + or - if you like.", "error");
  if (!row.phone && !row.email) go(back, "Add a phone number or an email so you can reach them.", "error");
  const resume = hiringFile(str(form, "resume_path"));
  const sb = await createClient();
  const { data, error } = isId(id)
    ? await sb.from("candidates").update({ ...row, ...(resume ? { resume_path: resume } : {}), updated_at: new Date().toISOString() }).eq("id", id).select("id").single()
    : await sb.from("candidates").insert({ ...row, resume_path: resume, created_by: user.id }).select("id").single();
  if (error || !data) go(back, "Could not save. Please try again.", "error");
  refresh(); go(`/hr/hiring/${data!.id}`, isId(id) ? "Saved." : "Candidate added.");
}

export async function setStage(form: FormData) {
  await requireHr();
  const id = str(form, "id"), stage = str(form, "stage") as Stage, back = `/hr/hiring/${id}`;
  if (!isId(id) || !(stage in STAGES)) go("/hr/hiring", "Something went wrong. Reload and try again.", "error");
  const { error } = await (await createClient()).from("candidates").update({ stage, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) go(back, error.message, "error");
  refresh(); go(back, `Moved to ${STAGES[stage]}.`);
}

// The offer: yearly CTC, joining date and the offer letter. Saving it moves a candidate who isn't offered yet to Offered.
export async function saveOffer(form: FormData) {
  await requireHr();
  const id = str(form, "id"), back = `/hr/hiring/${id}#offer`, ctc = str(form, "offer_ctc"), joining = str(form, "joining_on"), letter = hiringFile(str(form, "offer_letter_path"));
  if (!isId(id)) go("/hr/hiring", "Candidate not found.", "error");
  const amount = ctc ? Number(ctc) : null;
  if (amount != null && (!Number.isFinite(amount) || amount < 0 || amount > 1e9)) go(back, "Enter the yearly CTC in rupees, like 360000.", "error");
  if (joining && !isDay(joining)) go(back, "Pick the joining date.", "error");
  const sb = await createClient();
  const { data: c } = await sb.from("candidates").select("stage").eq("id", id).maybeSingle();
  if (!c) go("/hr/hiring", "Candidate not found.", "error");
  const before = ["applied", "screening", "interview", "selected"].includes(c!.stage);
  const { error } = await sb.from("candidates").update({ offer_ctc: amount, joining_on: joining || null, ...(letter ? { offer_letter_path: letter } : {}), ...(before ? { stage: "offered" } : {}), updated_at: new Date().toISOString() }).eq("id", id);
  if (error) go(back, error.message, "error");
  refresh(); go(back, before ? "Offer saved. Moved to Offered." : "Offer saved.");
}

export async function removeCandidate(form: FormData) {
  await requireHr();
  const id = str(form, "id");
  if (!isId(id)) go("/hr/hiring", "Candidate not found.", "error");
  const sb = await createClient();
  const { data: c } = await sb.from("candidates").select("resume_path, offer_letter_path").eq("id", id).maybeSingle();
  await sb.from("candidates").delete().eq("id", id);
  const files = [c?.resume_path, c?.offer_letter_path].filter((x): x is string => !!x);
  if (files.length) await createAdminClient().storage.from("staff-files").remove(files);
  refresh(); go("/hr/hiring", "Candidate removed.");
}

// Schedule a round with someone from the team; it moves an applied or screening candidate to Interview and tells the interviewer.
export async function scheduleInterview(form: FormData) {
  const { profile } = await requireHr();
  const cid = str(form, "candidate_id"), back = `/hr/hiring/${cid}#interviews`;
  const round = str(form, "round").slice(0, 60), at = str(form, "at"), mode = str(form, "mode") as keyof typeof MODES;
  if (!isId(cid)) go("/hr/hiring", "Candidate not found.", "error");
  if (!round) go(back, "Name the round, like Round 1 · Technical.", "error");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)) go(back, "Pick the date and time.", "error");
  if (!(mode in MODES)) go(back, "Pick how it happens.", "error");
  const who = await staffMember(str(form, "interviewer_id"));
  if (!who) go(back, "Pick who interviews them.", "error");
  const sb = await createClient();
  const { data: c } = await sb.from("candidates").select("full_name, role, stage").eq("id", cid).maybeSingle();
  if (!c) go("/hr/hiring", "Candidate not found.", "error");
  const when = istStamp(at.slice(0, 10), at.slice(11, 16));
  const { error } = await sb.from("interviews").insert({ candidate_id: cid, round, at: when, mode, interviewer_id: who!.id, recorded_by: profile.id });
  if (error) go(back, error.message, "error");
  if (c!.stage === "applied" || c!.stage === "screening") await sb.from("candidates").update({ stage: "interview", updated_at: new Date().toISOString() }).eq("id", cid);
  const time = new Date(when).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  if (who!.id !== profile.id) await tell(who!, `Interview: ${c!.full_name} for ${c!.role}`, [`${profile.full_name || "HR"} has asked you to interview ${c!.full_name} (${c!.role}): ${round}, ${time}, ${MODES[mode].toLowerCase()}.`, "Their resume and the feedback form are on your My HR page."],
    { label: "Open My HR", url: `${siteUrl()}${meFor(who!.role)}#interviews` });
  refresh(); go(back, `Interview scheduled with ${who!.full_name || who!.email}.`);
}

export async function removeInterview(form: FormData) {
  await requireHr();
  const id = str(form, "id"), cid = str(form, "candidate_id");
  if (isId(id)) await (await createClient()).from("interviews").delete().eq("id", id);
  refresh(); go(`/hr/hiring/${isId(cid) ? cid : ""}#interviews`, "Interview removed.");
}

// The interviewer (or HR) records the result, a 1–5 rating and what they thought.
export async function interviewFeedback(form: FormData) {
  const { profile } = await requireStaff();
  const id = str(form, "id"), isHr = profile.role === "admin" || has(profile, "hr");
  const db = createAdminClient();
  const { data: i } = isId(id) ? await db.from("interviews").select("candidate_id, interviewer_id, round, candidates(full_name)").eq("id", id).maybeSingle() : { data: null };
  const back = isHr && i ? `/hr/hiring/${i.candidate_id}#interviews` : `${meFor(profile.role)}?s=interviews#interviews`;
  if (!i || !(isHr || i.interviewer_id === profile.id)) go(back, "That interview isn't yours.", "error");
  const result = str(form, "result"), feedback = str(form, "feedback").slice(0, 1000);
  if (!["pass", "hold", "fail"].includes(result)) go(back, "Pick the result.", "error");
  if (!feedback) go(back, "Write a line or two about how it went.", "error");
  const { error } = await db.from("interviews").update({ result, rating: rating(form, "rating"), feedback, recorded_by: profile.id }).eq("id", id);
  if (error) go(back, error.message, "error");
  if (!isHr) await tell(await hrPeople(), `Interview feedback: ${i!.candidates?.full_name ?? "a candidate"}`, [`${profile.full_name || "The interviewer"} gave feedback on ${i!.round}: ${result === "pass" ? "pass" : result === "hold" ? "on hold" : "not a fit"}.`, feedback],
    { label: "Open the candidate", url: `${siteUrl()}/hr/hiring/${i!.candidate_id}` });
  refresh(`/hr/hiring/${i!.candidate_id}`); go(back, "Feedback saved. Thank you!");
}

/* ---------------- performance ---------------- */
// Start reviews for a period: each person writes a self-assessment, then their reporting manager (HR for those who report to Admin) rates them.
export async function startReviews(form: FormData) {
  const { profile } = await requireHr();
  const back = "/hr/reviews#start", period = str(form, "period").slice(0, 60), due = str(form, "due_on"), goals = str(form, "goals").slice(0, 2000) || null;
  if (!period) go(back, "Name the period, like Oct–Dec 2026.", "error");
  if (!isDay(due) || due < todayIST()) go(back, "Pick a due date from today on.", "error");
  const ids = form.getAll("user_id").map(String).filter(isId);
  if (!ids.length) go(back, "Pick at least one person.", "error");
  const db = createAdminClient();
  const { data: people } = await db.from("profiles").select("id, email, role, reports_to").in("id", ids).in("role", [...STAFF_ROLES]).neq("role", "admin").eq("is_demo", false);
  const { data: bosses } = await db.from("profiles").select("id").in("id", (people ?? []).map((p) => p.reports_to).filter((x): x is string => !!x)).in("role", [...STAFF_ROLES]).neq("role", "admin");
  const rows = (people ?? []).map((p) => ({ user_id: p.id, period, due_on: due, goals, reviewer_id: p.reports_to && p.reports_to !== p.id && bosses?.some((b) => b.id === p.reports_to) ? p.reports_to : null, created_by: profile.id }));
  const { data: made, error } = await (await createClient()).from("reviews").upsert(rows, { onConflict: "user_id,period", ignoreDuplicates: true }).select("user_id");
  if (error) go(back, "Could not start the reviews. Please try again.", "error");
  const started = (people ?? []).filter((p) => made?.some((m) => m.user_id === p.id));
  await Promise.all(started.map((p) => tell(p, `Performance review: ${period}`, [`HR has started your performance review for ${period}. Write your self-assessment by ${niceDay(due)}.`, ...(goals ? [`Goals: ${goals.slice(0, 200)}`] : [])],
    { label: "Write it", url: `${siteUrl()}${meFor(p.role)}#reviews` })));
  const skipped = rows.length - started.length;
  refresh(); go("/hr/reviews", `Started ${started.length} review${started.length === 1 ? "" : "s"}${skipped ? ` (${skipped} already had one for ${period})` : ""}.`);
}

// Each person's own goals (targets, KPIs) on a review still waiting for the self-assessment: set by HR, or by their reviewer
// (the manager they report to). Monthly reviews with these goals are everyone's monthly targets.
export async function setGoals(form: FormData) {
  const { profile } = await requireStaff();
  const isHr = profile.role === "admin" || has(profile, "hr"), id = str(form, "id"), goals = str(form, "goals").slice(0, 2000) || null;
  const back = str(form, "back") === "/hr/reviews" && isHr ? "/hr/reviews" : `${meFor(profile.role)}?s=goals#goals`;
  const db = createAdminClient();
  const { data: rv } = isId(id) ? await db.from("reviews").select("user_id, status, period, reviewer_id").eq("id", id).maybeSingle() : { data: null };
  if (!rv || rv.status !== "self" || !(rv.reviewer_id === profile.id || (isHr && rv.user_id !== profile.id))) go(back, "You can't set goals on this review.", "error");
  const { error } = await db.from("reviews").update({ goals, recorded_by: profile.id }).eq("id", id).eq("status", "self");
  if (error) go(back, error.message, "error");
  const p = await staffMember(rv!.user_id);
  if (p && goals) await tell(p, `Your goals for ${rv!.period}`, [`${profile.full_name || "Your manager"} has set your goals for ${rv!.period}:`, goals.slice(0, 500)], { label: "See them", url: `${siteUrl()}${meFor(p.role)}#reviews` });
  refresh(); go(back, "Goals saved; they've been told.");
}

export async function selfReview(form: FormData) {
  const { profile } = await requireStaff();
  const here = `${meFor(profile.role)}?s=reviews#reviews`, id = str(form, "id"), note = str(form, "self_note").slice(0, 2000), r = rating(form, "self_rating");
  const db = createAdminClient();
  const { data: rv } = isId(id) ? await db.from("reviews").select("user_id, status, period, reviewer_id").eq("id", id).maybeSingle() : { data: null };
  if (!rv || rv.user_id !== profile.id || rv.status !== "self") go(here, "This review isn't waiting for you.", "error");
  if (!r || !note) go(here, "Rate yourself and write how the period went.", "error");
  const { error } = await db.from("reviews").update({ self_rating: r, self_note: note, self_at: new Date().toISOString(), status: "manager", recorded_by: profile.id }).eq("id", id).eq("status", "self");
  if (error) go(here, error.message, "error");
  const boss = rv!.reviewer_id ? await staffMember(rv!.reviewer_id) : null, who = profile.full_name || profile.email || "A team member";
  if (boss) await tell(boss, `Review to write: ${who}`, [`${who} has written their self-assessment for ${rv!.period}. It's your turn to rate them.`], { label: "Write the review", url: `${siteUrl()}${meFor(boss.role)}#to-review` });
  else await tell(await hrPeople(), `Review to write: ${who}`, [`${who} has written their self-assessment for ${rv!.period}. They report to Admin, so HR writes the review.`], { label: "Write the review", url: `${siteUrl()}/hr/reviews` });
  refresh(); go(here, `Sent to ${boss ? boss.full_name || "your manager" : "HR"} for the review.`);
}

// Their reporting manager, or HR, rates them and writes feedback. That closes the review.
export async function managerReview(form: FormData) {
  const { profile } = await requireStaff();
  const isHr = profile.role === "admin" || has(profile, "hr"), id = str(form, "id"), note = str(form, "manager_note").slice(0, 2000), r = rating(form, "manager_rating");
  const back = str(form, "back") === "/hr/reviews" && isHr ? "/hr/reviews" : `${meFor(profile.role)}?s=to-review#to-review`;
  const db = createAdminClient();
  const { data: rv } = isId(id) ? await db.from("reviews").select("user_id, status, period, reviewer_id").eq("id", id).maybeSingle() : { data: null };
  if (!rv || rv.status !== "manager") go(back, "This review isn't waiting for a manager.", "error");
  if (rv!.user_id === profile.id) go(back, "You can't review yourself.", "error");
  if (!isHr && rv!.reviewer_id !== profile.id) go(back, "Only their manager or HR can write this review.", "error");
  if (!r || !note) go(back, "Give a rating and write your feedback.", "error");
  const { error } = await db.from("reviews").update({ manager_rating: r, manager_note: note, manager_at: new Date().toISOString(), manager_by: profile.id, status: "done", recorded_by: profile.id }).eq("id", id).eq("status", "manager");
  if (error) go(back, error.message, "error");
  const p = await staffMember(rv!.user_id);
  if (p) await tell(p, `Your review for ${rv!.period} is ready`, [`${profile.full_name || "Your manager"} has written your performance review for ${rv!.period}.`], { label: "Read it", url: `${siteUrl()}${meFor(p.role)}#reviews` });
  refresh(); go(back, "Review done. They can read it on their My HR.");
}

// HR's own assessment, added once the manager's review is done.
export async function hrReview(form: FormData) {
  const { profile } = await requireHr();
  const id = str(form, "id"), note = str(form, "hr_note").slice(0, 2000), r = rating(form, "hr_rating"), back = "/hr/reviews#done";
  const db = createAdminClient();
  const { data: rv } = isId(id) ? await db.from("reviews").select("user_id, status, period, hr_at").eq("id", id).maybeSingle() : { data: null };
  if (!rv || rv.status !== "done") go(back, "HR adds its assessment after the manager's review.", "error");
  if (rv!.hr_at) go(back, "HR has assessed this review already.", "error");
  if (rv!.user_id === profile.id) go(back, "You can't assess your own review.", "error");
  if (!r || !note) go(back, "Give a rating and write your assessment.", "error");
  const { error } = await db.from("reviews").update({ hr_rating: r, hr_note: note, hr_at: new Date().toISOString(), hr_by: profile.id, recorded_by: profile.id }).eq("id", id).is("hr_at", null);
  if (error) go(back, error.message, "error");
  const p = await staffMember(rv!.user_id);
  if (p) await tell(p, `HR added to your review for ${rv!.period}`, [`${profile.full_name || "HR"} has added HR's assessment to your performance review for ${rv!.period}.`], { label: "Read it", url: `${siteUrl()}${meFor(p.role)}#reviews` });
  refresh(); go(back, "HR assessment added. They can read it on their My HR.");
}

export async function removeReview(form: FormData) {
  await requireHr();
  const id = str(form, "id");
  if (isId(id)) await (await createClient()).from("reviews").delete().eq("id", id);
  refresh(); go("/hr/reviews", "Review removed.");
}

export async function addPlan(form: FormData) {
  const { profile } = await requireHr();
  const back = "/hr/reviews#plans", from = str(form, "starts_on"), to = str(form, "ends_on");
  const reason = str(form, "reason").slice(0, 1000), goals = str(form, "goals").slice(0, 2000);
  const p = await staffMember(str(form, "user_id"));
  if (!p || p.id === profile.id) go(back, "Pick the person.", "error");
  if (!reason || !goals) go(back, "Write why and what has to improve.", "error");
  if (!isDay(from) || !isDay(to) || to < from) go(back, "Pick the start and end dates.", "error");
  const { error } = await (await createClient()).from("improvement_plans").insert({ user_id: p!.id, reason, goals, starts_on: from, ends_on: to, created_by: profile.id });
  if (error) go(back, error.message, "error");
  await tell(p!, "An improvement plan for you", [`HR has set up an improvement plan for you, ${niceDay(from)} to ${niceDay(to)}.`, `What has to improve: ${goals.slice(0, 200)}`], { label: "Read it", url: `${siteUrl()}${meFor(p!.role)}#reviews` });
  refresh(); go(back, "Improvement plan added.");
}

export async function closePlan(form: FormData) {
  await requireHr();
  const id = str(form, "id"), status = str(form, "status"), outcome = str(form, "outcome").slice(0, 1000) || null, to = str(form, "ends_on");
  if (!isId(id) || !["passed", "extended", "closed"].includes(status)) go("/hr/reviews#plans", "Pick how it ended.", "error");
  if (status === "extended" && !isDay(to)) go("/hr/reviews#plans", "Pick the new end date.", "error");
  const { error } = await (await createClient()).from("improvement_plans").update({ status: status as "passed" | "extended" | "closed", outcome, ...(status === "extended" ? { ends_on: to } : {}) }).eq("id", id);
  if (error) go("/hr/reviews#plans", error.message, "error");
  refresh(); go("/hr/reviews#plans", "Plan updated.");
}

export async function addRecognition(form: FormData) {
  const { profile } = await requireHr();
  const back = "/hr/reviews#recognition", title = str(form, "title").slice(0, 80), note = str(form, "note").slice(0, 300) || null;
  const p = await staffMember(str(form, "user_id"));
  if (!p) go(back, "Pick the person.", "error");
  if (!title) go(back, "Give it a title, like Star performer, December.", "error");
  const { error } = await (await createClient()).from("recognitions").insert({ user_id: p!.id, title, note, created_by: profile.id });
  if (error) go(back, error.message, "error");
  await notify([{ user_id: p!.id, title: title, body: note ?? `From ${profile.full_name || "HR"}. Well done!`, url: `${meFor(p!.role)}#reviews` }]);
  refresh(); go(back, `${p!.full_name || "They"} will see it on their My HR.`);
}

export async function removeRecognition(form: FormData) {
  await requireHr();
  const id = str(form, "id");
  if (isId(id)) await (await createClient()).from("recognitions").delete().eq("id", id);
  refresh(); go("/hr/reviews#recognition", "Removed.");
}

// A candidate who joined: HR makes their team account (or turns their student account into one), with their role, department,
// designation, joining date and manager. Admins are told, since a role gives access.
export async function createJoinerAccount(form: FormData) {
  const { user, profile } = await requireHr();
  const id = str(form, "id"), back = `/hr/hiring/${id}`, role = str(form, "role") as GivableRole, dept = str(form, "department_id"), boss = str(form, "reports_to");
  if (!isId(id)) go("/hr/hiring", "Unknown candidate.", "error");
  if (!(GIVABLE_ROLES as readonly string[]).includes(role)) go(back, "Pick what they'll do (their role).", "error");
  const db = createAdminClient();
  const { data: c } = await db.from("candidates").select("full_name, email, role, stage, joining_on, profile_id").eq("id", id).maybeSingle();
  if (!c || c.stage !== "joined") go(back, "Move them to Joined first.", "error");
  if (c!.profile_id) go(back, "Their account is made already.", "error");
  const email = (c!.email ?? "").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) go(back, "Add their email to the candidate first.", "error");
  const made = await teamAccountFor(email, c!.full_name, role, { department_id: isId(dept) ? dept : null, designation: str(form, "designation").slice(0, 80) || c!.role,
    joined_on: c!.joining_on, reports_to: isId(boss) ? boss : null });
  if ("error" in made) go(back, made.error!, "error");
  await db.from("candidates").update({ profile_id: made.id!, updated_at: new Date().toISOString() }).eq("id", id);
  const { data: admins } = await db.from("profiles").select("id, email").eq("role", "admin").eq("is_demo", false).neq("id", user.id);
  if (admins?.length) await tell(admins, `New team account: ${c!.full_name}`, [`${profile.full_name || "HR"} made a team account for ${c!.full_name} (${email}) as ${ROLE_LABEL[role]}.`], { label: "Team", url: `${siteUrl()}/admin/team` });
  refresh("/hr/employees");
  redirect(`/hr/employees/${made.id}?ok=${encodeURIComponent(`${made.created ? "Account made" : "Their account is now a team account"}; ${c!.full_name} has been emailed how to sign in. Fill in the rest of their record here.`)}`);
}
