"use server";
// Placements: companies and their contact log, openings, students' applications through to the offer and joining, and interview
// rounds; students apply, withdraw and keep their skills from Career in their portal. Written with the service key after checks;
// recorded_by names who did it in the history.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlacement, requireStudent, safeNext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { sendEmail, siteUrl } from "@/lib/email";
import { notify, tell } from "@/lib/notify";
import { addDays, isDay, niceDay } from "@/lib/hr";
import { meetingWhen } from "@/lib/work";
import { APP_STATUS, canApply, forCourses, lpa, MODES, OPEN_APP, type AppStatus } from "@/lib/placements";
import { studentPool } from "@/lib/placement-pool";
import { has, roleOrAdmin } from "@/lib/roles";
import { signId } from "@/lib/signed";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const opt = (f: FormData, k: string, max: number) => str(f, k).slice(0, max) || null;
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const go = (to: string, msg: string, kind: "ok" | "error" = "ok"): never => {
  const [path, hash] = to.split("#");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`);
};
const refresh = () => { for (const p of ["/placement-cell", "/portal/career", "/admin/placements", "/admin"]) revalidatePath(p, "layout"); };
const career = `${siteUrl()}/portal/career`;
const studentOf = async (id: string) => (await createAdminClient().from("profiles").select("id, email, full_name").eq("id", id).eq("role", "student").maybeSingle()).data;
async function team() {
  const { data } = await createAdminClient().from("profiles").select("id, email, role, extra_roles").or(roleOrAdmin("placement")).eq("is_demo", false);
  const own = (data ?? []).filter((p) => has(p, "placement"));
  return own.length ? own : (data ?? []).filter((p) => p.role === "admin");
}

/* ---------- companies ---------- */
export async function saveCompany(form: FormData) {
  const { user } = await requirePlacement();
  const id = str(form, "id"), back = isId(id) ? `/placement-cell/companies/${id}` : "/placement-cell/companies", web = str(form, "website");
  const name = str(form, "name").slice(0, 120);
  if (!name) go(back, "Add the company's name.", "error");
  if (web && !/^https?:\/\/\S+$/.test(web)) go(back, "The website must start with https://", "error");
  const row = { name, website: web.slice(0, 300) || null, industry: opt(form, "industry", 60), city: opt(form, "city", 60), contact_name: opt(form, "contact_name", 80),
    contact_role: opt(form, "contact_role", 80), contact_email: opt(form, "contact_email", 120), contact_phone: opt(form, "contact_phone", 20), notes: opt(form, "notes", 2000), recorded_by: user.id };
  const db = createAdminClient();
  const { data, error } = isId(id) ? await db.from("companies").update(row).eq("id", id).select("id").single() : await db.from("companies").insert({ ...row, created_by: user.id }).select("id").single();
  if (error) go(back, error.code === "23505" ? `${name} is already in the list.` : error.message, "error");
  refresh(); go(`/placement-cell/companies/${data!.id}`, isId(id) ? "Saved." : `${name} added. Add an opening when they have one.`);
}
export async function removeCompany(form: FormData) {
  await requirePlacement();
  const id = str(form, "id"), db = createAdminClient();
  if (!isId(id)) go("/placement-cell/companies", "Pick a company.", "error");
  const { count } = await db.from("openings").select("id", { count: "exact", head: true }).eq("company_id", id);
  if (count) go(`/placement-cell/companies/${id}`, "This company has openings. Remove those first (or keep the company for the record).", "error");
  await db.from("companies").delete().eq("id", id);
  refresh(); go("/placement-cell/companies", "Company removed.");
}
export async function addCompanyNote(form: FormData) {
  const { user } = await requirePlacement();
  const id = str(form, "company_id"), note = str(form, "note").slice(0, 1000), back = `/placement-cell/companies/${id}#log`;
  if (!isId(id) || !note) go(back, "Write what happened.", "error");
  const { error } = await createAdminClient().from("company_notes").insert({ company_id: id, note, created_by: user.id });
  if (error) go(back, error.message, "error");
  refresh(); go(back, "Added to the log.");
}

/* ---------- openings ---------- */
export async function saveOpening(form: FormData) {
  const { user } = await requirePlacement();
  const id = str(form, "id"), company = str(form, "company_id"), back = isId(id) ? `/placement-cell/openings/${id}` : safeNext(str(form, "back"), "/placement-cell/openings");
  const title = str(form, "title").slice(0, 120), by = str(form, "apply_by"), positions = Math.round(Number(str(form, "positions")) || 1);
  if (!isId(company)) go(back, "Pick the company.", "error");
  if (!title) go(back, "Add the role, like Junior DevOps Engineer.", "error");
  if (by && !isDay(by)) go(back, "Pick a date to apply by, or leave it empty.", "error");
  if (positions < 1 || positions > 500) go(back, "Positions: between 1 and 500.", "error");
  const courses = form.getAll("courses").map(String).filter(isId);
  const row = { company_id: company, title, kind: str(form, "kind") === "internship" ? "internship" : "job", location: opt(form, "location", 80), package: opt(form, "package", 60),
    positions, courses, requirements: opt(form, "requirements", 2000), apply_by: by || null, status: str(form, "status") === "closed" ? "closed" : "open", recorded_by: user.id };
  const db = createAdminClient();
  const { data, error } = isId(id) ? await db.from("openings").update(row).eq("id", id).select("id").single() : await db.from("openings").insert({ ...row, created_by: user.id }).select("id").single();
  if (error) go(back, error.message, "error");
  let told = "";
  if (!isId(id) && row.status === "open" && form.get("tell") === "on") {
    // eligible students of the opening's courses: a bell each, and an email each (one by one, so nobody sees the others' addresses)
    const { data: co } = await db.from("companies").select("name").eq("id", company).single();
    const who = (await studentPool()).filter((s) => canApply(s.standing) && forCourses(courses, s.courses));
    const subject = `New ${row.kind === "internship" ? "internship" : "job"}: ${title} at ${co?.name ?? "a company"}`;
    await notify(who.map((s) => ({ user_id: s.id, title: subject, body: [row.location, row.package, by ? `apply by ${niceDay(by)}` : null].filter(Boolean).join(" · "), url: "/portal/career", key: `opening:${data!.id}:${s.id}` })));
    let mailed = 0;
    for (const s of who.slice(0, 100)) if (s.email && (await sendEmail(s.email, subject, [`Hi ${(s.full_name || "there").split(" ")[0]},`, `${co?.name} is hiring: ${title}${row.location ? ` in ${row.location}` : ""}${row.package ? ` (${row.package})` : ""}.`, ...(by ? [`Apply by ${niceDay(by)} from Career in your portal.`] : ["Apply from Career in your portal."])], { label: "See it and apply", url: career }))) mailed++;
    told = ` ${who.length} eligible student${who.length === 1 ? "" : "s"} told${mailed ? ` (${mailed} by email)` : ""}.`;
  }
  refresh(); go(`/placement-cell/openings/${data!.id}`, (isId(id) ? "Saved." : "Opening added.") + told);
}
export async function removeOpening(form: FormData) {
  await requirePlacement();
  const id = str(form, "id"), db = createAdminClient();
  if (!isId(id)) go("/placement-cell/openings", "Pick an opening.", "error");
  const { count } = await db.from("placement_applications").select("id", { count: "exact", head: true }).eq("opening_id", id);
  if (count) go(`/placement-cell/openings/${id}`, "Students have applied to this opening. Close it instead, so their history stays.", "error");
  await db.from("openings").delete().eq("id", id);
  refresh(); go("/placement-cell/openings", "Opening removed.");
}

/* ---------- applications ---------- */
// The Placements team puts eligible students forward for an opening (they're shortlisted and told).
export async function addApplicants(form: FormData) {
  const { user } = await requirePlacement();
  const id = str(form, "opening_id"), back = `/placement-cell/openings/${id}#applicants`, ids = form.getAll("student_id").map(String).filter(isId);
  if (!isId(id) || !ids.length) go(back, "Tick at least one student.", "error");
  const db = createAdminClient();
  const { data: o } = await db.from("openings").select("title, companies(name)").eq("id", id).single();
  const pool = (await studentPool()).filter((s) => ids.includes(s.id) && s.standing !== "placed" && s.standing !== "opted_out");
  const { data: made, error } = await db.from("placement_applications").upsert(pool.map((s) => ({ opening_id: id, student_id: s.id, status: "shortlisted", applied_by: user.id, recorded_by: user.id })),
    { onConflict: "opening_id,student_id", ignoreDuplicates: true }).select("student_id");
  if (error) go(back, error.message, "error");
  const added = pool.filter((s) => made?.some((m) => m.student_id === s.id));
  for (const s of added) await tell(s, `Shortlisted: ${o!.title} at ${o!.companies?.name}`, [`The Placements team has put you forward for ${o!.title} at ${o!.companies?.name}.`, "We'll let you know about the interview."], { label: "Open Career", url: career });
  refresh(); go(back, `${added.length} student${added.length === 1 ? "" : "s"} shortlisted${ids.length > added.length ? ` (${ids.length - added.length} skipped: already on it, placed or opted out)` : ""}.`);
}

export async function apply(form: FormData) {
  const { user, profile } = await requireStudent("/portal/career");
  const id = str(form, "opening_id"), back = "/portal/career#openings", today = todayIST();
  const db = createAdminClient();
  const [{ data: o }, [me]] = await Promise.all([isId(id) ? db.from("openings").select("id, title, status, apply_by, courses, companies(name)").eq("id", id).maybeSingle() : Promise.resolve({ data: null }), studentPool(user.id)]);
  if (!o || o.status !== "open" || (o.apply_by && o.apply_by < today)) go(back, "This opening isn't taking applications any more.", "error");
  if (!me || !canApply(me.standing)) go(back, "You can apply once you're eligible for placements (complete your course first).", "error");
  if (!forCourses(o!.courses, me!.courses)) go(back, "This opening is for students of other courses.", "error");
  const { error } = await db.from("placement_applications").insert({ opening_id: id, student_id: user.id, note: opt(form, "note", 500), applied_by: user.id, recorded_by: user.id });
  if (error) go(back, error.code === "23505" ? "You've already applied to this one." : error.message, "error");
  const who = profile.full_name || profile.email || "A student";
  await notify((await team()).map((p) => ({ user_id: p.id, title: `${who} applied: ${o!.title} at ${o!.companies?.name}`, url: `/placement-cell/openings/${id}#applicants` })));
  refresh(); go("/portal/career#applications", `Applied to ${o!.title} at ${o!.companies?.name}. The Placements team will be in touch.`);
}
export async function withdraw(form: FormData) {
  const { user } = await requireStudent("/portal/career");
  const id = str(form, "id"), db = createAdminClient(), back = "/portal/career#applications";
  const { data: a } = isId(id) ? await db.from("placement_applications").select("student_id, status").eq("id", id).maybeSingle() : { data: null };
  if (!a || a.student_id !== user.id || !OPEN_APP.includes(a.status as AppStatus)) go(back, "This application can't be withdrawn.", "error");
  await db.from("placement_applications").update({ status: "withdrawn", updated_at: new Date().toISOString(), recorded_by: user.id }).eq("id", id);
  refresh(); go(back, "Application withdrawn.");
}

// The Placements team moves an application on: status, the offer (package, dates) and a note. Placed adds a website placement record
// (private until the student agrees to be shown).
export async function setApplication(form: FormData) {
  const { user } = await requirePlacement();
  const id = str(form, "id"), status = str(form, "status") as AppStatus, db = createAdminClient();
  const { data: a } = isId(id) ? await db.from("placement_applications").select("*, openings(id, title, kind, courses, companies(name))").eq("id", id).maybeSingle() : { data: null };
  const back = safeNext(str(form, "back"), a ? `/placement-cell/openings/${a.opening_id}#applicants` : "/placement-cell/openings");
  if (!a || !(status in APP_STATUS)) go(back, "Pick a status.", "error");
  const ctc = str(form, "offer_ctc"), od = str(form, "offer_date"), jd = str(form, "joining_date");
  const rupees = ctc ? Number(ctc.replace(/,/g, "")) : null;
  if (rupees != null && (!Number.isFinite(rupees) || rupees < 0 || rupees > 1e8)) go(back, "Write the yearly package in rupees, like 450000.", "error");
  if ((od && !isDay(od)) || (jd && !isDay(jd))) go(back, "Pick proper dates.", "error");
  if (status === "placed" && !jd && !a!.joining_date) go(back, "Add the joining date to mark them placed.", "error");
  const row = { status, note: opt(form, "note", 500), offer_ctc: rupees != null ? Math.round(rupees * 100) : null, offer_date: od || null, joining_date: jd || null, updated_at: new Date().toISOString(), recorded_by: user.id };
  const { error } = await db.from("placement_applications").update(row).eq("id", id);
  if (error) go(back, error.message, "error");
  const o = a!.openings!, co = o.companies?.name ?? "the company", s = await studentOf(a!.student_id);
  if (status === "placed" && a!.status !== "placed" && s) {
    const { data: e } = await db.from("enrolments").select("course_id, completed_at").eq("student_id", s.id).order("completed_at", { ascending: false, nullsFirst: false });
    const course = e?.find((x) => !o.courses.length || o.courses.includes(x.course_id))?.course_id ?? e?.[0]?.course_id ?? null;
    await db.from("placements").upsert({ application_id: id, student_id: s.id, name: s.full_name || s.email || "Student", company: co, role: o.title, kind: o.kind, course_id: course,
      offer_date: row.offer_date ?? row.joining_date, salary_band: row.offer_ctc ? lpa(row.offer_ctc) : null, public: false }, { onConflict: "application_id", ignoreDuplicates: true });
  }
  if (a!.status === "placed" && status !== "placed") await db.from("placements").delete().eq("application_id", id).eq("public", false);
  if (s && status !== a!.status && status !== "applied" && status !== "withdrawn") {
    const lines = {
      shortlisted: [`You've been shortlisted for ${o.title} at ${co}.`, "We'll let you know about the interview."],
      interview: [`You're through to the interviews for ${o.title} at ${co}. The schedule is under Career in your portal.`],
      offered: [`Congratulations! ${co} has offered you ${o.title}${row.offer_ctc ? ` at ${lpa(row.offer_ctc)}` : ""}.`, ...(row.joining_date ? [`Joining date: ${niceDay(row.joining_date)}.`] : [])],
      placed: [`Congratulations on joining ${co} as ${o.title}! All the best from everyone at Arka.`],
      rejected: [`${co} has decided not to go ahead with your application for ${o.title}. Keep going: more openings are on the way.`],
    }[status as "shortlisted" | "interview" | "offered" | "placed" | "rejected"];
    await tell(s, `${o.title} at ${co}: ${APP_STATUS[status][0]}`, lines, { label: "Open Career", url: career });
  }
  refresh(); go(back, "Saved.");
}

/* ---------- interviews ---------- */
export async function scheduleInterview(form: FormData) {
  const { user } = await requirePlacement();
  const id = str(form, "application_id"), at = str(form, "at"), mode = str(form, "mode"), round = str(form, "round").slice(0, 60) || "Interview", db = createAdminClient();
  const { data: a } = isId(id) ? await db.from("placement_applications").select("student_id, status, opening_id, openings(title, companies(name))").eq("id", id).maybeSingle() : { data: null };
  const back = a ? `/placement-cell/openings/${a.opening_id}#applicants` : "/placement-cell/openings";
  if (!a || !OPEN_APP.includes(a.status as AppStatus)) go(back, "Interviews are for applications still in progress.", "error");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)) go(back, "Pick the date and time.", "error");
  if (!(mode in MODES)) go(back, "Pick online, in person or phone.", "error");
  const ts = new Date(`${at}:00+05:30`).toISOString(), place = opt(form, "place", 300);
  const { error } = await db.from("placement_interviews").insert({ application_id: id, round, at: ts, mode, place, created_by: user.id, recorded_by: user.id });
  if (error) go(back, error.message, "error");
  if (a!.status === "applied" || a!.status === "shortlisted") await db.from("placement_applications").update({ status: "interview", updated_at: new Date().toISOString(), recorded_by: user.id }).eq("id", id);
  const s = await studentOf(a!.student_id), o = a!.openings!;
  if (s) await tell(s, `Interview: ${o.title} at ${o.companies?.name}`, [`${round} for ${o.title} at ${o.companies?.name}: ${meetingWhen(ts)} (IST), ${MODES[mode as keyof typeof MODES].toLowerCase()}.`, ...(place ? [`Where: ${place}`] : []), "All the best! Ask the Placements team if you need help preparing."], { label: "Open Career", url: career });
  refresh(); go(back, `${round} scheduled; the student has been told.`);
}
export async function interviewResult(form: FormData) {
  const { user } = await requirePlacement();
  const id = str(form, "id"), result = str(form, "result"), db = createAdminClient();
  const { data: i } = isId(id) ? await db.from("placement_interviews").select("application_id, placement_applications(opening_id)").eq("id", id).maybeSingle() : { data: null };
  const back = safeNext(str(form, "back"), i ? `/placement-cell/openings/${i.placement_applications?.opening_id}#applicants` : "/placement-cell/openings");
  if (!i || !["pending", "passed", "failed", "no_show"].includes(result)) go(back, "Pick the result.", "error");
  await db.from("placement_interviews").update({ result, feedback: opt(form, "feedback", 1000), recorded_by: user.id }).eq("id", id);
  refresh(); go(back, "Result saved.");
}
export async function removeInterview(form: FormData) {
  await requirePlacement();
  const id = str(form, "id"), back = safeNext(str(form, "back"), "/placement-cell/openings");
  if (isId(id)) await createAdminClient().from("placement_interviews").delete().eq("id", id);
  refresh(); go(back, "Interview removed.");
}

/* ---------- students ---------- */
export async function setStudent(form: FormData) {
  const { user } = await requirePlacement();
  const id = str(form, "student_id"), status = str(form, "status"), back = `/placement-cell/students/${id}`;
  if (!isId(id) || !["", "eligible", "not_eligible", "opted_out"].includes(status)) go(back, "Pick a status.", "error");
  const { error } = await createAdminClient().from("placement_students").upsert({ student_id: id, status: status || null, note: opt(form, "note", 300), updated_by: user.id, updated_at: new Date().toISOString() });
  if (error) go(back, error.message, "error");
  refresh(); go(back, "Saved.");
}
// Career in the student portal: their skills, and opting out of (or back into) placements. Only the team marks eligibility.
export async function saveCareer(form: FormData) {
  const { user } = await requireStudent("/portal/career");
  const db = createAdminClient();
  const { data: cur } = await db.from("placement_students").select("status").eq("student_id", user.id).maybeSingle();
  const out = form.get("opt_out") === "on";
  const status = out ? "opted_out" : cur?.status === "opted_out" ? null : cur?.status ?? null;
  const { error } = await db.from("placement_students").upsert({ student_id: user.id, skills: opt(form, "skills", 500), status, updated_by: user.id, updated_at: new Date().toISOString() });
  if (error) go("/portal/career#profile", error.message, "error");
  refresh(); go("/portal/career#profile", out ? "Saved. You won't get placement openings until you opt back in." : "Saved.");
}

/* ---------- career prep: resources, coding challenges, mock interviews ---------- */
const PREP = "/placement-cell/prep";
const KINDS = ["resume", "interview", "challenge"] as const;
// Placements adds a resume or interview resource, or a coding challenge, for everyone or one course.
export async function addPrep(form: FormData) {
  const { profile } = await requirePlacement();
  const kind = str(form, "kind") as (typeof KINDS)[number], title = str(form, "title").slice(0, 160), url = str(form, "url"), body = opt(form, "body", 4000), course = str(form, "course_id");
  if (!KINDS.includes(kind)) go(PREP, "Pick what it is.", "error");
  if (title.length < 3) go(PREP, "Give it a title.", "error");
  if (url && !/^https:\/\/\S+$/.test(url)) go(PREP, "The link should start with https://", "error");
  if (!url && !body) go(PREP, "Add a link or some text.", "error");
  const { error } = await createAdminClient().from("career_resources").insert({ kind, title, url: url ? url.slice(0, 500) : null, body, course_id: isId(course) ? course : null, created_by: profile.id });
  if (error) go(PREP, "Could not save. Please try again.", "error");
  refresh(); go(`${PREP}#resources`, "Added. Students see it on their Career page.");
}
export async function removePrep(form: FormData) {
  await requirePlacement();
  const id = str(form, "id");
  if (isId(id)) await createAdminClient().from("career_resources").delete().eq("id", id);
  refresh(); go(`${PREP}#resources`, "Removed.");
}

// A student marks a coding challenge solved (with a link to their solution), or not solved after all. The database checks it's theirs.
export async function solveChallenge(form: FormData) {
  await requireStudent("/portal/career");
  const id = str(form, "id"), url = str(form, "url"), undo = str(form, "undo") === "1";
  if (!isId(id)) go("/portal/career#prep", "Challenge not found.", "error");
  if (url && !/^https:\/\/\S+$/.test(url)) go("/portal/career#prep", "The solution link should start with https://", "error");
  const sb = await createClient();
  const { error } = undo ? await sb.from("challenge_solves").delete().eq("resource_id", id) : await sb.from("challenge_solves").insert({ resource_id: id, url: url ? url.slice(0, 500) : null });
  if (error && !undo) go("/portal/career#prep", error.code === "23505" ? "Already marked solved." : "Could not save. Please try again.", "error");
  revalidatePath("/portal/career");
  go("/portal/career#prep", undo ? "Marked as not solved." : "Nice work! Marked as solved.");
}

// Mock interviews: the student asks (one open request at a time); Placements schedules, then records feedback.
export async function requestMock(form: FormData) {
  const { profile } = await requireStudent("/portal/mock-interview");
  const topic = str(form, "topic").slice(0, 200), note = opt(form, "note", 1000), back = "/portal/mock-interview";
  if (topic.length < 3) go(back, "Say what you'd like to practise.", "error");
  const db = createAdminClient();
  const { data: open } = await db.from("mock_interviews").select("id").eq("student_id", profile.id).in("status", ["requested", "scheduled"]).limit(1);
  if (open?.length) go(back, "You already have a mock interview requested or booked.", "error");
  const { data: mine } = await db.from("enrolments").select("id").eq("student_id", profile.id).eq("status", "active").limit(1);
  if (!mine?.length) go(back, "Mock interviews are for students with a course.", "error");
  const { data: m, error } = await db.from("mock_interviews").insert({ student_id: profile.id, topic, note }).select("id").single();
  if (error || !m) go(back, "Could not send. Please try again.", "error");
  await notify((await team()).map((p) => ({ user_id: p.id, title: `Mock interview request: ${profile.full_name || profile.email}`, body: topic, url: `${PREP}#mock-${m!.id}` })));
  refresh(); go(back, "Requested. The Placements team will pick a time and let you know.");
}
export async function cancelMock(form: FormData) {
  const { profile } = await requireStudent("/portal/mock-interview");
  const placement = profile.role === "admin" || has(profile, "placement"), id = str(form, "id");
  const back = placement && str(form, "from") === "prep" ? `${PREP}#mock` : "/portal/mock-interview";
  if (!isId(id)) go(back, "Not found.", "error");
  const db = createAdminClient();
  let q = db.from("mock_interviews").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", id).in("status", ["requested", "scheduled"]);
  if (!placement) q = q.eq("student_id", profile.id); // students cancel only their own
  const { data: m } = await q.select("student_id, topic").maybeSingle();
  if (m && m.student_id !== profile.id) await notify([{ user_id: m.student_id, title: "Your mock interview was cancelled", body: `${m.topic}. Ask for another one any time.`, url: "/portal/mock-interview" }]);
  refresh(); go(back, m ? "Cancelled." : "Already done or cancelled.");
}
export async function scheduleMock(form: FormData) {
  await requirePlacement();
  const id = str(form, "id"), when = str(form, "at"), place = opt(form, "place", 500), by = str(form, "interviewer_id"), back = `${PREP}#mock-${id}`;
  if (!isId(id)) go(PREP, "Not found.", "error");
  const at = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when) ? new Date(`${when}:00+05:30`) : null; // the time is typed in India time
  if (!at || isNaN(+at) || +at < Date.now() - 36e5) go(back, "Pick a date and time (not in the past).", "error");
  const db = createAdminClient();
  const { data: who } = isId(by) ? await db.from("profiles").select("id, email, full_name, role").eq("id", by).neq("role", "student").maybeSingle() : { data: null };
  const { data: m } = await db.from("mock_interviews").update({ status: "scheduled", at: at!.toISOString(), place, interviewer_id: who?.id ?? null, updated_at: new Date().toISOString() })
    .eq("id", id).in("status", ["requested", "scheduled"]).select("student_id, topic").maybeSingle();
  if (!m) go(PREP, "Already done or cancelled.", "error");
  const s = await studentOf(m!.student_id), line = `${meetingWhen(at!.toISOString())} (IST)${place ? ` · ${place}` : ""}`;
  if (s) await tell(s, `Mock interview booked: ${meetingWhen(at!.toISOString())}`, [`Your mock interview (${m!.topic}) is on ${line}.`, ...(who ? [`Interviewer: ${who.full_name || "from the Arka team"}.`] : []), "Join on time with your resume ready."], { label: "See details", url: `${siteUrl()}/portal/mock-interview` });
  if (who && who.id !== s?.id) await tell(who, `You're taking a mock interview: ${s?.full_name || "a student"}`, [`${m!.topic}, on ${line}.`, "Share your feedback with the Placements team after, so they can record it for the student."]);
  refresh(); go(back, "Scheduled. The student has been told.");
}
export async function finishMock(form: FormData) {
  await requirePlacement();
  const id = str(form, "id"), feedback = opt(form, "feedback", 4000), rating = Number(str(form, "rating")), back = `${PREP}#mock-${id}`;
  if (!isId(id)) go(PREP, "Not found.", "error");
  if (!feedback) go(back, "Write the feedback for the student.", "error");
  if (!(rating >= 1 && rating <= 5)) go(back, "Pick a rating from 1 to 5.", "error");
  const { data: m } = await createAdminClient().from("mock_interviews").update({ status: "done", feedback, rating, updated_at: new Date().toISOString() })
    .eq("id", id).in("status", ["scheduled", "done"]).select("student_id, topic").maybeSingle();
  if (!m) go(back, "Schedule it first.", "error");
  const s = await studentOf(m!.student_id);
  if (s) await tell(s, "Feedback on your mock interview", [`${m!.topic}: rated ${rating}/5.`, feedback!.slice(0, 600)], { label: "Read it", url: `${siteUrl()}/portal/mock-interview` });
  refresh(); go(back, "Feedback saved. The student has been told.");
}

// Send chosen applicants' profiles to the company: an email with a signed link to a page with each student's details and
// resume, working for 30 days. The students are told; the opening keeps a record (with the link, to paste elsewhere too).
export async function shareProfiles(form: FormData) {
  const { user, profile } = await requirePlacement();
  const id = str(form, "opening_id"), back = `/placement-cell/openings/${id}#send`;
  const ids = [...new Set(form.getAll("student_id").map(String))].filter(isId), message = opt(form, "message", 1000);
  const to = [...new Set(str(form, "to").toLowerCase().split(/[,;\s]+/).filter(Boolean))];
  if (!isId(id)) go("/placement-cell/openings", "Pick the opening.", "error");
  if (!ids.length) go(back, "Tick the students whose profiles to send.", "error");
  if (ids.length > 50) go(back, "Send up to 50 profiles at a time.", "error");
  if (!to.length || to.length > 3 || to.some((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || e.length > 120)) go(back, "Enter the company's email (up to 3, separated by commas).", "error");
  const db = createAdminClient();
  const [{ data: o }, { data: apps }] = await Promise.all([
    db.from("openings").select("title, companies(name)").eq("id", id).maybeSingle(),
    db.from("placement_applications").select("student_id").eq("opening_id", id).in("student_id", ids).not("status", "in", "(rejected,withdrawn)"),
  ]);
  if (!o) go("/placement-cell/openings", "That opening isn't there any more.", "error");
  const pick = (apps ?? []).map((a) => a.student_id);
  if (pick.length !== ids.length) go(back, "Some of those students aren't applicants for this opening any more. Reload and try again.", "error");
  const { data: share, error } = await db.from("profile_shares").insert({ opening_id: id, student_ids: pick, sent_to: to.join(", "), message, expires_on: addDays(todayIST(), 30), sent_by: user.id }).select("id").single();
  if (error || !share) go(back, error?.message ?? "Couldn't save it.", "error");
  const link = `${siteUrl()}/profiles/${signId("profiles", share!.id)}`, co = o!.companies?.name ?? "your company";
  const mailed = await sendEmail(to, `${pick.length} student profile${pick.length === 1 ? "" : "s"} for ${o!.title} · Arka Infotech`, [
    "Hello,", ...(message ? [message] : []), `Here ${pick.length === 1 ? "is the profile" : `are the profiles of ${pick.length} students`} from Arka Infotech for ${o!.title} at ${co}, with ${pick.length === 1 ? "their resume" : "their resumes"}. The link works for 30 days.`,
    `Reply to this email to set up interviews.${profile.full_name ? ` ${profile.full_name}, Placements, Arka Infotech` : ""}`,
  ], { label: "See the profiles", url: link }, profile.email ?? undefined);
  await notify(pick.map((s) => ({ user_id: s, title: `Your profile was sent to ${co}`, body: `For ${o!.title}. We'll tell you when they reply.`, url: "/portal/career", key: `share:${share!.id}:${s}` })));
  refresh();
  go(back, mailed ? `Sent ${pick.length} profile${pick.length === 1 ? "" : "s"} to ${to.join(", ")}.` : `Saved, but email isn't set up: copy the link below and send it yourself.`, mailed ? "ok" : "error");
}
