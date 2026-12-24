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
import { tell } from "@/lib/notify";
import { addDays, balances, holidaySet, hrSettings, isDay, istStamp, LEAVE_KINDS, LIMITED, niceDay, OPEN, STAFF_ROLES, workingDays, type LeaveKind } from "@/lib/hr";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const go = (to: string, msg: string, kind: "ok" | "error" = "ok"): never => {
  const [path, hash] = to.split("#");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`);
};
const refresh = () => { for (const p of ["/hr", "/hr/attendance", "/hr/leave", "/sales/me", "/trainer/me", "/manager/me", "/hr/me", "/accounts/me"]) revalidatePath(p); };
const span = (from: string, to: string) => (from === to ? niceDay(from) : `${niceDay(from)} – ${niceDay(to)}`);
// HR staff, or the admins if there's no one in HR yet
async function hrPeople() {
  const { data } = await createAdminClient().from("profiles").select("id, email, role").in("role", ["hr", "admin"]).eq("is_demo", false);
  const hr = (data ?? []).filter((p) => p.role === "hr");
  return hr.length ? hr : data ?? [];
}

/* ---------- attendance: the person themselves, stamped with the server's clock ---------- */
export async function checkIn(form: FormData) {
  const { user, profile } = await requireStaff();
  const day = todayIST();
  const db = createAdminClient();
  const { data: row } = await db.from("staff_attendance").select("check_in").eq("user_id", user.id).eq("day", day).maybeSingle();
  if (row?.check_in) go(meFor(profile.role), "You've already checked in today.", "error");
  const { error } = await db.from("staff_attendance").upsert({ user_id: user.id, day, check_in: new Date().toISOString(), wfh: form.get("wfh") === "on" });
  if (error) go(meFor(profile.role), error.message, "error");
  refresh(); go(meFor(profile.role), "Checked in. Have a good day!");
}
export async function checkOut() {
  const { user, profile } = await requireStaff();
  const { data } = await createAdminClient().from("staff_attendance").update({ check_out: new Date().toISOString() })
    .eq("user_id", user.id).eq("day", todayIST()).not("check_in", "is", null).is("check_out", null).select("day");
  refresh(); go(meFor(profile.role), data?.length ? "Checked out. See you tomorrow!" : "Check in first.", data?.length ? "ok" : "error");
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
  const isHr = profile.role === "admin" || profile.role === "hr";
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
  const start = str(form, "start");
  if (!/^\d{2}:\d{2}$/.test(start)) go("/hr/leave#settings", "Enter the office start time like 10:00.", "error");
  const weekOff = form.getAll("weekOff").map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (weekOff.length > 3) go("/hr/leave#settings", "Pick at most 3 weekly off days.", "error");
  const { error } = await createAdminClient().from("admin_settings").upsert({ key: "hr", value: { casual: n("casual"), sick: n("sick"), earned: n("earned"), start, grace: Math.min(120, n("grace")), weekOff, probation: Math.min(24, n("probation")), reportReminder: form.get("reportReminder") === "on" } });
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
