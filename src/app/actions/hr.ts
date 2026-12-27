"use server";
// HR: staff check-in/out, leave (employee → reporting manager → HR) and the HR team's tools.
// Employees can't write these tables themselves (RLS); each action checks who may do what, then writes with the service key.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { meFor, requireHr, requireStaff, safeNext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { siteUrl } from "@/lib/email";
import { notify, tell } from "@/lib/notify";
import { HR_ONLY_DOCS, personalDetails, STAFF_DOC_KINDS, type StaffDocKind } from "@/lib/org";
import { addDays, ASSET_KINDS, balances, distance, holidaySet, JOINING_STEPS, metres, hrSettings, isDay, istClock, istStamp, LEAVE_KINDS, LIMITED, niceDay, OPEN, REQUEST_KINDS, STAFF_ROLES, workingDays, type AssetKind, type LeaveKind, type RequestKind } from "@/lib/hr";
import { has, roleOrAdmin } from "@/lib/roles";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const go = (to: string, msg: string, kind: "ok" | "error" = "ok"): never => {
  const [path, hash] = to.split("#");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`);
};
const refresh = () => { for (const p of ["/hr", "/hr/attendance", "/hr/leave", "/hr/requests", "/sales/me", "/trainer/me", "/manager/me", "/hr/me", "/accounts/me", "/placement-cell/me", "/operations/me"]) revalidatePath(p); };
const span = (from: string, to: string) => (from === to ? niceDay(from) : `${niceDay(from)} – ${niceDay(to)}`);
// HR staff, or the admins if there's no one in HR yet
async function hrPeople() {
  const { data } = await createAdminClient().from("profiles").select("id, email, role, extra_roles").or(roleOrAdmin("hr")).eq("is_demo", false);
  const hr = (data ?? []).filter((p) => has(p, "hr"));
  return hr.length ? hr : (data ?? []).filter((p) => p.role === "admin");
}

/* ---------- attendance: the person themselves, stamped with the server's clock ---------- */
// When HR has set the office location, an office check-in must come from near it (the browser sends where it is and how sure it is).
export async function checkIn(form: FormData) {
  const { user, profile } = await requireStaff();
  const day = todayIST(), here = meFor(profile.role), wfh = form.get("wfh") === "on";
  const db = createAdminClient();
  const [{ data: row }, s] = await Promise.all([db.from("staff_attendance").select("check_in").eq("user_id", user.id).eq("day", day).maybeSingle(), hrSettings()]);
  if (row?.check_in) go(here, "You've already checked in today.", "error");
  let where = {};
  if (s.office && !wfh) {
    const lat = Number(str(form, "lat")), lng = Number(str(form, "lng")), sure = Math.min(1000, Math.max(0, Number(str(form, "accuracy")) || 0));
    if (!str(form, "lat") || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) go(here, "Allow this site to use your location to check in at the office, or tick Working from home.", "error");
    const m = metres({ lat, lng }, s.office);
    if (m - sure > s.office.radius) go(here, `You're about ${distance(m)} from the office. Check in when you get there, or tick Working from home.`, "error");
    where = { check_in_lat: Math.round(lat * 1e6) / 1e6, check_in_lng: Math.round(lng * 1e6) / 1e6, check_in_distance: m };
  }
  const { error } = await db.from("staff_attendance").upsert({ user_id: user.id, day, check_in: new Date().toISOString(), wfh, ...where });
  if (error) go(here, error.message, "error");
  refresh(); go(here, "Checked in. Have a good day!");
}
export async function checkOut() {
  const { user, profile } = await requireStaff();
  const db = createAdminClient(), now = new Date();
  const { data: row } = await db.from("staff_attendance").select("break_start, break_minutes").eq("user_id", user.id).eq("day", todayIST()).not("check_in", "is", null).is("check_out", null).maybeSingle();
  if (!row) go(meFor(profile.role), "Check in first.", "error");
  // checking out during a break ends the break
  const mins = row!.break_minutes + (row!.break_start ? Math.round((now.getTime() - Date.parse(row!.break_start)) / 6e4) : 0);
  await db.from("staff_attendance").update({ check_out: now.toISOString(), break_start: null, break_minutes: Math.min(1440, mins) }).eq("user_id", user.id).eq("day", todayIST()).is("check_out", null);
  refresh(); go(meFor(profile.role), "Checked out. See you tomorrow!");
}

// Breaks: start one, and end it to add its minutes to the day. Working hours leave breaks out.
export async function toggleBreak() {
  const { user, profile } = await requireStaff();
  const db = createAdminClient(), now = new Date(), here = meFor(profile.role);
  const { data: row } = await db.from("staff_attendance").select("break_start, break_minutes").eq("user_id", user.id).eq("day", todayIST()).not("check_in", "is", null).is("check_out", null).maybeSingle();
  if (!row) go(here, "Check in first.", "error");
  const { error } = await db.from("staff_attendance").update(row!.break_start
    ? { break_start: null, break_minutes: Math.min(1440, row!.break_minutes + Math.round((now.getTime() - Date.parse(row!.break_start)) / 6e4)) }
    : { break_start: now.toISOString() }).eq("user_id", user.id).eq("day", todayIST());
  if (error) go(here, error.message, "error");
  refresh(); go(here, row!.break_start ? "Welcome back." : "Break started. Press End break when you're back.");
}

/* ---------- leave ---------- */
export async function applyLeave(form: FormData) {
  const { user, profile } = await requireStaff();
  const here = `${meFor(profile.role)}#leave`, today = todayIST();
  const kind = str(form, "kind") as LeaveKind, from = str(form, "from"), to = str(form, "to") || from, half = form.get("half_day") === "on", reason = str(form, "reason").slice(0, 500);
  if (!(kind in LEAVE_KINDS)) go(here, "Pick the type of leave.", "error");
  if (!isDay(from) || !isDay(to) || to < from) go(here, "Pick the first and last day.", "error");
  if (from < addDays(today, -30)) go(here, "Leave can be applied up to 30 days back. Ask HR to record anything older.", "error");
  if (to > addDays(from, 60)) go(here, "One request can cover up to 60 days.", "error");
  if (half && from !== to) go(here, "A half day is a single day: pick the same first and last day.", "error");
  if (!reason) go(here, "Add a reason.", "error");
  const s = await hrSettings();
  const work = workingDays(from, to, await holidaySet(from, to), s.weekOff);
  if (!work.length) go(here, "Those days are all holidays or weekly offs.", "error");
  const days = half ? 0.5 : work.length;
  const db = createAdminClient();
  const { data: clash } = await db.from("leave_requests").select("from_day, to_day").eq("user_id", user.id).in("status", ["approved", ...OPEN]).lte("from_day", to).gte("to_day", from).limit(1);
  if (clash?.length) go(here, `You already have leave for ${span(clash[0].from_day, clash[0].to_day)}. Cancel it first to change the dates.`, "error");
  if ((LIMITED as readonly string[]).includes(kind)) {
    const b = (await balances(user.id, from.slice(0, 4))).find((x) => x.kind === kind)!;
    if (days > b.left) go(here, `Only ${b.left} day${b.left === 1 ? "" : "s"} of ${LEAVE_KINDS[kind].toLowerCase()} left in ${from.slice(0, 4)} (waiting requests included). Apply the rest as unpaid leave.`, "error");
  }
  // first approver: their reporting manager (someone on the team other than themselves); reporting to Admin → straight to HR
  const { data: boss } = profile.reports_to ? await db.from("profiles").select("id, email, full_name, role").eq("id", profile.reports_to).in("role", [...STAFF_ROLES]).maybeSingle() : { data: null };
  const manager = boss && boss.id !== user.id ? boss : null;
  const { error } = await db.from("leave_requests").insert({ user_id: user.id, kind, from_day: from, to_day: to, half_day: half, days, reason, status: manager ? "manager" : "hr", manager_id: manager?.id ?? null });
  if (error) go(here, error.message, "error");
  const who = profile.full_name || profile.email || "A team member";
  const lines = [`${who} has asked for ${LEAVE_KINDS[kind].toLowerCase()}: ${span(from, to)} (${days} day${days === 1 ? "" : "s"}${half ? ", half day" : ""}).`, `Reason: ${reason}`];
  if (manager) await tell(manager, `Leave request from ${who}`, [...lines, "It needs your approval first, then HR's."], { label: "Review it", url: `${siteUrl()}${meFor(manager.role)}#approvals` });
  else await tell(await hrPeople(), `Leave request from ${who}`, lines, { label: "Review it", url: `${siteUrl()}/hr/leave` });
  refresh(); go(here, manager ? `Sent to ${manager.full_name || "your manager"} for approval, then HR.` : "Sent to HR for approval.");
}

export async function cancelLeave(form: FormData) {
  const { user, profile } = await requireStaff();
  const here = `${meFor(profile.role)}#leave`;
  const db = createAdminClient();
  const { data: r } = await db.from("leave_requests").select("status, from_day").eq("id", str(form, "id")).eq("user_id", user.id).maybeSingle();
  if (!r || !((OPEN as readonly string[]).includes(r.status) || (r.status === "approved" && r.from_day > todayIST()))) go(here, "This request can't be cancelled any more. Ask HR.", "error");
  await db.from("leave_requests").update({ status: "cancelled", decided_by: user.id, decided_at: new Date().toISOString() }).eq("id", str(form, "id"));
  refresh(); go(here, "Request cancelled.");
}

// Approve or reject. The reporting manager decides first (a manager who is HR or Admin decides for good);
// HR and admins can decide at either step. Nobody decides their own request.
export async function decideLeave(form: FormData) {
  const { user, profile } = await requireStaff();
  const back = safeNext(str(form, "back"), meFor(profile.role)), id = str(form, "id"), approve = str(form, "decision") === "approve", note = str(form, "note").slice(0, 300) || null;
  if (!isId(id)) go(back, "Request not found.", "error");
  const db = createAdminClient();
  const { data: r } = await db.from("leave_requests").select("*").eq("id", id).maybeSingle();
  if (!r || !(OPEN as readonly string[]).includes(r.status)) go(back, "This request was already decided.", "error");
  if (r!.user_id === user.id) go(back, "You can't decide your own leave.", "error");
  const isHr = profile.role === "admin" || has(profile, "hr");
  const asManager = r!.status === "manager" && r!.manager_id === user.id;
  if (!isHr && !asManager) go(back, "Only their manager or HR can decide this.", "error");
  const now = new Date().toISOString();
  const status = !approve ? "rejected" : isHr ? "approved" : "hr";
  const { error } = await db.from("leave_requests").update({
    status, note, ...(asManager ? { manager_at: now } : {}), ...(status === "hr" ? {} : { decided_by: user.id, decided_at: now }),
  }).eq("id", id).eq("status", r!.status); // still in the state we read: a double click can't decide twice
  if (error) go(back, error.message, "error");
  const { data: p } = await db.from("profiles").select("id, full_name, email, role").eq("id", r!.user_id).maybeSingle();
  const what = `${LEAVE_KINDS[r!.kind as LeaveKind].toLowerCase()} for ${span(r!.from_day, r!.to_day)}`, by = profile.full_name || "your manager";
  if (status === "hr") await tell(await hrPeople(), `Leave for ${p?.full_name || "a team member"} approved by their manager`, [`${by} approved ${p?.full_name || "their"} ${what}. It now needs HR's approval.`], { label: "Review it", url: `${siteUrl()}/hr/leave` });
  else if (p) await tell(p, `Your leave was ${status}`, [`Your ${what} was ${status} by ${by}.`, ...(note ? [`Note: ${note}`] : [])], { label: "See your leave", url: `${siteUrl()}${meFor(p.role)}#leave` });
  refresh(); go(back, status === "hr" ? "Approved. It goes to HR next." : status === "approved" ? "Leave approved." : "Leave rejected.");
}

/* ---------- HR tools ---------- */
// Correct or record someone's attendance for a day (times in IST). Both times empty removes the day's record.
export async function saveAttendance(form: FormData) {
  const { user } = await requireHr();
  const uid = str(form, "user_id"), day = str(form, "day"), inAt = str(form, "check_in"), outAt = str(form, "check_out"), back = `/hr/attendance?day=${day}`;
  if (!isId(uid) || !isDay(day)) go("/hr/attendance", "Something went wrong. Reload and try again.", "error");
  const t = (v: string) => /^\d{2}:\d{2}$/.test(v);
  if ((inAt && !t(inAt)) || (outAt && !t(outAt))) go(back, "Enter times like 09:30.", "error");
  if (outAt && !inAt) go(back, "Add the check-in time too.", "error");
  if (inAt && outAt && outAt < inAt) go(back, "Check-out must be after check-in.", "error");
  const sb = await createClient();
  const { error } = !inAt
    ? await sb.from("staff_attendance").delete().eq("user_id", uid).eq("day", day)
    : await sb.from("staff_attendance").upsert({ user_id: uid, day, check_in: istStamp(day, inAt), check_out: outAt ? istStamp(day, outAt) : null, wfh: form.get("wfh") === "on", note: str(form, "note").slice(0, 300) || null, edited_by: user.id });
  if (error) go(back, error.message, "error");
  refresh(); go(back, "Attendance saved.");
}

export async function saveHrSettings(form: FormData) {
  await requireHr();
  const n = (k: string) => Math.min(365, Math.max(0, Math.round(Number(str(form, k)) || 0)));
  const start = str(form, "start"), end = str(form, "end");
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) go("/hr/leave#settings", "Enter office hours like 10:00 and 19:00.", "error");
  if (end <= start) go("/hr/leave#settings", "The office must close after it opens.", "error");
  const weekOff = form.getAll("weekOff").map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (weekOff.length > 3) go("/hr/leave#settings", "Pick at most 3 weekly off days.", "error");
  // office location: both empty turns the check off
  const lat = str(form, "office_lat"), lng = str(form, "office_lng"), radius = Math.round(Number(str(form, "office_radius")) || 0);
  if ((lat || lng) && !(Math.abs(Number(lat)) <= 90 && Math.abs(Number(lng)) <= 180 && lat && lng)) go("/hr/leave#settings", "Enter the office latitude and longitude (or press Use where I am), or leave both empty.", "error");
  if ((lat || lng) && !(radius >= 50 && radius <= 5000)) go("/hr/leave#settings", "Allow check-ins within 50 to 5,000 metres of the office.", "error");
  const office = lat && lng ? { lat: Number(lat), lng: Number(lng), radius } : null;
  const { error } = await createAdminClient().from("admin_settings").upsert({ key: "hr", value: { casual: n("casual"), sick: n("sick"), earned: n("earned"), start, end, grace: Math.min(120, n("grace")), weekOff,
    probation: Math.min(24, n("probation")), reportReminder: form.get("reportReminder") === "on", notice: Math.min(180, n("notice")), office } });
  if (error) go("/hr/leave#settings", error.message, "error");
  refresh(); go("/hr/leave#settings", "Settings saved.");
}

export async function addHoliday(form: FormData) {
  await requireHr();
  const day = str(form, "day"), name = str(form, "name").slice(0, 80);
  if (!isDay(day) || !name) go("/hr/holidays", "Pick a date and give it a name.", "error");
  const { error } = await (await createClient()).from("holidays").upsert({ day, name });
  if (error) go("/hr/holidays", error.message, "error");
  refresh(); go(`/hr/holidays?year=${day.slice(0, 4)}`, `${name} added.`);
}
export async function deleteHoliday(form: FormData) {
  await requireHr();
  const day = str(form, "day");
  if (isDay(day)) await (await createClient()).from("holidays").delete().eq("day", day);
  refresh(); go(`/hr/holidays?year=${day.slice(0, 4)}`, "Holiday removed.");
}

/* ---------------- employee profile and documents ---------------- */
// Their own personal details from My HR (work details such as department and work location stay with HR).
export async function saveMyProfile(form: FormData) {
  const { profile } = await requireStaff();
  const here = `${meFor(profile.role)}?s=profile#profile`;
  const p = personalDetails(form);
  if (p.error) go(here, p.error, "error");
  const { error } = await (await createClient()).from("profiles").update(p.row!).eq("id", profile.id);
  if (error) go(here, "Could not save. Please try again.", "error");
  revalidatePath(meFor(profile.role));
  go(here, "Profile saved.");
}

const docBack = (form: FormData, fallback: string) => {
  const b = str(form, "back");
  const to = /^\/(hr\/employees|admin\/team)\/[0-9a-f-]{36}$|^\/(sales|trainer|manager|hr|accounts)\/me$/.test(b) ? b : fallback;
  return `${to}?s=documents#documents`; // the message shows beside the documents
};
const isHrRole = (p: { role: string; extra_roles: string[] }) => p.role === "admin" || has(p, "hr");

// The file is already in storage (the uploader puts it under staff/<their id>/); this records it. Employees add their own; HR adds anyone's, letters included.
export async function addStaffDocument(form: FormData) {
  const { profile } = await requireStaff();
  const isHr = isHrRole(profile), user = str(form, "user_id"), kind = str(form, "kind"), path = str(form, "file_path"), here = docBack(form, meFor(profile.role));
  if (!isId(user) || (user !== profile.id && !isHr)) go(here, "You can only add your own documents.", "error");
  if (!(kind in STAFF_DOC_KINDS)) go(here, "Pick what the document is.", "error");
  if (HR_ONLY_DOCS.includes(kind as StaffDocKind) && !isHr) go(here, "HR adds offer, appointment and experience letters.", "error");
  if (!new RegExp(`^staff/${user}/[^/]+$`).test(path)) go(here, "Upload the file first.", "error");
  const db = createAdminClient();
  if (user !== profile.id) {
    const { data: t } = await db.from("profiles").select("role").eq("id", user).maybeSingle();
    if (!t || !(STAFF_ROLES as readonly string[]).includes(t.role)) go(here, "That person isn't on the team.", "error");
  }
  const { error } = await db.from("staff_documents").insert({ user_id: user, kind: kind as StaffDocKind, file_path: path, note: str(form, "note").slice(0, 120) || null, added_by: profile.id });
  if (error) go(here, "Could not save the document. Please try again.", "error");
  revalidatePath(here.split(/[?#]/)[0]);
  go(here, "Document added.");
}

// HR removes any document; employees take back their own uploads until HR has verified them.
export async function removeStaffDocument(form: FormData) {
  const { profile } = await requireStaff();
  const here = docBack(form, meFor(profile.role)), db = createAdminClient(), id = str(form, "id");
  const { data: d } = isId(id) ? await db.from("staff_documents").select("id, user_id, file_path, verified_at, added_by").eq("id", id).maybeSingle() : { data: null };
  if (!d || !(isHrRole(profile) || (d.user_id === profile.id && d.added_by === profile.id && !d.verified_at))) go(here, "That document can't be removed.", "error");
  await db.from("staff_documents").delete().eq("id", d!.id);
  await db.storage.from("staff-files").remove([d!.file_path]);
  revalidatePath(here.split(/[?#]/)[0]);
  go(here, "Document removed.");
}

export async function verifyStaffDocument(form: FormData) {
  const { profile } = await requireHr();
  const here = docBack(form, "/hr/employees"), id = str(form, "id"), on = form.get("verified") === "1";
  if (!isId(id)) go(here, "Document not found.", "error");
  await createAdminClient().from("staff_documents").update(on ? { verified_at: new Date().toISOString(), verified_by: profile.id } : { verified_at: null, verified_by: null }).eq("id", id);
  revalidatePath(here.split(/[?#]/)[0]);
  go(here, on ? "Marked as verified." : "No longer marked verified.");
}

/* ---------------- requests to HR and announcements ---------------- */
// Any team member: fix a day's attendance (times in IST), or ask for a letter, an ID card, an asset or anything else.
export async function askHr(form: FormData) {
  const { user, profile } = await requireStaff();
  const here = `${meFor(profile.role)}?s=requests#requests`, today = todayIST();
  const kind = str(form, "kind") as RequestKind, details = str(form, "details").slice(0, 500);
  if (!(kind in REQUEST_KINDS)) go(here, "Pick what you need.", "error");
  if (!details) go(here, "Say what you need (for a correction, what happened).", "error");
  let fix = {};
  if (kind === "correction") {
    const day = str(form, "day"), inAt = str(form, "check_in"), outAt = str(form, "check_out"), t = (v: string) => /^\d{2}:\d{2}$/.test(v);
    if (!isDay(day) || day > today || day < addDays(today, -60)) go(here, "Pick the day, up to 60 days back.", "error");
    if ((!inAt && !outAt) || (inAt && !t(inAt)) || (outAt && !t(outAt))) go(here, "Enter the right check-in or check-out time (or both), like 09:30.", "error");
    if (inAt && outAt && outAt < inAt) go(here, "Check-out must be after check-in.", "error");
    fix = { day, check_in: inAt || null, check_out: outAt || null };
  }
  const db = createAdminClient();
  const { count } = await db.from("hr_requests").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("status", "open");
  if ((count ?? 0) >= 10) go(here, "You have 10 requests waiting already. Wait for HR to answer some first.", "error");
  const { error } = await db.from("hr_requests").insert({ user_id: user.id, kind, details, ...fix, recorded_by: user.id });
  if (error) go(here, "Could not send it. Please try again.", "error");
  const who = profile.full_name || profile.email || "A team member";
  await tell(await hrPeople(), `${who}: ${REQUEST_KINDS[kind].toLowerCase()}`, [details], { label: "Open requests", url: `${siteUrl()}/hr/requests` });
  refresh(); go(here, "Sent to HR.");
}

// HR: approve a correction (it fixes the day's attendance) or mark a request done, or turn it down with a note.
export async function decideRequest(form: FormData) {
  const { user, profile } = await requireHr();
  const id = str(form, "id"), ok = str(form, "decision") === "done", note = str(form, "note").slice(0, 300) || null, back = "/hr/requests";
  const db = createAdminClient();
  const { data: r } = isId(id) ? await db.from("hr_requests").select("*").eq("id", id).maybeSingle() : { data: null };
  if (!r || r.status !== "open") go(back, "This request was already answered.", "error");
  if (r!.user_id === user.id) go(back, "Another HR person or an admin answers your own requests.", "error");
  if (!ok && !note) go(back, "Say why you're turning it down.", "error");
  if (ok && r!.kind === "correction") {
    const { data: was } = await db.from("staff_attendance").select("*").eq("user_id", r!.user_id).eq("day", r!.day!).maybeSingle();
    const inAt = r!.check_in ? istStamp(r!.day!, r!.check_in.slice(0, 5)) : was?.check_in ?? null, outAt = r!.check_out ? istStamp(r!.day!, r!.check_out.slice(0, 5)) : was?.check_out ?? null;
    if (!inAt) go(back, "The day has no check-in time: ask them to send one, or fix it under Attendance.", "error");
    if (outAt && outAt < inAt!) go(back, `Check-out would be before check-in (${istClock(inAt!)}). Fix it under Attendance instead.`, "error");
    const { error } = await (await createClient()).from("staff_attendance").upsert({ user_id: r!.user_id, day: r!.day!, check_in: inAt, check_out: outAt, wfh: was?.wfh ?? false,
      note: `Corrected on request: ${r!.details}`.slice(0, 300), edited_by: user.id, break_minutes: was?.break_minutes ?? 0, break_start: null });
    if (error) go(back, error.message, "error");
  }
  const { error } = await db.from("hr_requests").update({ status: ok ? "done" : "rejected", note, decided_by: user.id, decided_at: new Date().toISOString(), recorded_by: user.id }).eq("id", id).eq("status", "open");
  if (error) go(back, error.message, "error");
  const { data: p } = await db.from("profiles").select("id, email, role").eq("id", r!.user_id).maybeSingle();
  const what = r!.kind === "correction" ? `attendance correction for ${niceDay(r!.day!)}` : REQUEST_KINDS[r!.kind as RequestKind].toLowerCase();
  if (p) await tell(p, ok ? `HR has done your request` : `HR turned down your request`, [`Your request (${what}) was ${ok ? (r!.kind === "correction" ? "approved and your attendance fixed" : "marked done") : "turned down"} by ${profile.full_name || "HR"}.`, ...(note ? [`Note: ${note}`] : [])],
    { label: "See your requests", url: `${siteUrl()}${meFor(p.role)}#requests` });
  refresh(); go(back, ok ? (r!.kind === "correction" ? "Approved. Their attendance is fixed." : "Marked done.") : "Turned down.");
}

// Announcements to the whole team: on everyone's My HR until the end date, with a bell.
export async function postAnnouncement(form: FormData) {
  const { user } = await requireHr();
  const back = "/hr/requests#announcements", title = str(form, "title").slice(0, 120), body = str(form, "body").slice(0, 1000), until = str(form, "until");
  if (title.length < 3 || !body) go(back, "Give the announcement a title and some text.", "error");
  if (until && (!isDay(until) || until < todayIST())) go(back, "Show until must be today or later.", "error");
  const { data, error } = await (await createClient()).from("announcements").insert({ title, body, audience: "staff", until: until || null, created_by: user.id }).select("id").single();
  if (error) go(back, error.message, "error");
  const { data: team } = await createAdminClient().from("profiles").select("id, role").in("role", [...STAFF_ROLES]).eq("is_demo", false).neq("id", user.id);
  await notify((team ?? []).map((p) => ({ user_id: p.id, title: `Announcement: ${title}`, body: body.slice(0, 300), url: `${meFor(p.role)}#announcements`, key: `announcement:${data!.id}:${p.id}` })));
  refresh(); go(back, "Announcement posted.");
}
export async function removeAnnouncement(form: FormData) {
  await requireHr();
  const id = str(form, "id");
  if (isId(id)) await (await createClient()).from("announcements").delete().eq("id", id).eq("audience", "staff");
  refresh(); go("/hr/requests#announcements", "Announcement removed.");
}

/* ---------- company assets: what there is and who has it ---------- */
export async function saveAsset(form: FormData) {
  const { user } = await requireHr();
  const id = str(form, "id"), back = safeNext(str(form, "back"), "/hr/assets"), kind = str(form, "kind"), name = str(form, "name").slice(0, 120);
  const holder = str(form, "holder_id"), issued = str(form, "issued_on");
  if (!(kind in ASSET_KINDS) || !name) go(back, "Give the asset a type and a name.", "error");
  if (holder && !isId(holder)) go(back, "Unknown person.", "error");
  const db = createAdminClient();
  const before = isId(id) ? (await db.from("assets").select("holder_id").eq("id", id).maybeSingle()).data : null;
  const row = { kind, name, serial: str(form, "serial").slice(0, 80) || null, holder_id: holder || null, note: str(form, "note").slice(0, 500) || null, recorded_by: user.id,
    issued_on: holder ? (isDay(issued) ? issued : before?.holder_id === holder ? undefined : todayIST()) : null };
  const { error } = isId(id) ? await db.from("assets").update(row).eq("id", id) : await db.from("assets").insert(row);
  if (error) go(back, error.message, "error");
  if (holder && holder !== before?.holder_id) await tellHolder(holder, { kind, name, serial: row.serial });
  revalidatePath("/hr", "layout"); go(back, holder && holder !== before?.holder_id ? "Saved and handed over." : "Saved.");
}
// Hand an asset to someone, or take it back to the office (holder left empty).
export async function moveAsset(form: FormData) {
  const { user } = await requireHr();
  const id = str(form, "id"), holder = str(form, "holder_id"), back = safeNext(str(form, "back"), "/hr/assets");
  if (!isId(id) || (holder && !isId(holder))) go(back, "Pick the asset.", "error");
  const db = createAdminClient();
  const { data: a } = await db.from("assets").update({ holder_id: holder || null, issued_on: holder ? todayIST() : null, recorded_by: user.id }).eq("id", id).select("kind, name, serial").maybeSingle();
  if (!a) go(back, "That asset isn't on the list.", "error");
  if (holder) await tellHolder(holder, a!);
  revalidatePath("/hr", "layout"); go(back, holder ? "Handed over." : "Back in the office.");
}
async function tellHolder(holder: string, a: { kind: string; name: string; serial: string | null }) {
  const { data: p } = await createAdminClient().from("profiles").select("id, email, role").eq("id", holder).maybeSingle();
  if (p) await tell(p, `${a.name} is now with you`, [`HR has noted that you have the company's ${ASSET_KINDS[a.kind as AssetKind].toLowerCase()} "${a.name}"${a.serial ? ` (${a.serial})` : ""}. Please return it when you leave or are asked to.`], { label: "See it on My HR", url: `${siteUrl()}${meFor(p.role)}#assets` });
}
export async function deleteAsset(form: FormData) {
  await requireHr();
  const id = str(form, "id"), back = safeNext(str(form, "back"), "/hr/assets");
  if (isId(id)) await createAdminClient().from("assets").delete().eq("id", id);
  revalidatePath("/hr", "layout"); go(back, "Asset removed from the list.");
}

// A new joiner's checklist: the ticked steps are done (unticking takes a step back off).
export async function saveJoining(form: FormData) {
  const { user } = await requireHr();
  const id = str(form, "user_id"), back = safeNext(str(form, "back"), `/hr/employees/${id}#joining`);
  if (!isId(id)) go("/hr/employees", "Unknown person.", "error");
  const ticked = form.getAll("step").map(String).filter((s) => s in JOINING_STEPS), db = createAdminClient();
  const { data: had } = await db.from("onboarding_steps").select("step").eq("user_id", id);
  const add = ticked.filter((s) => !had?.some((h) => h.step === s)), drop = (had ?? []).map((h) => h.step).filter((s) => !ticked.includes(s));
  if (add.length) await db.from("onboarding_steps").insert(add.map((step) => ({ user_id: id, step, done_by: user.id })));
  if (drop.length) await db.from("onboarding_steps").delete().eq("user_id", id).in("step", drop);
  revalidatePath("/hr", "layout"); go(back, `Checklist saved: ${ticked.length} of ${Object.keys(JOINING_STEPS).length} done.`);
}
