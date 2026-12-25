"use server";
// Offboarding. A team member resigns from My HR (HR and their manager are told); HR accepts it with the last working day (they're
// then serving notice), runs the checklist (handover, assets, final settlement, removing access) and closes it. The person writes
// handover notes and gives an exit interview on My HR. Written with the service key after checks; recorded_by names who did it.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { meFor, requireHr, requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { siteUrl } from "@/lib/email";
import { tell } from "@/lib/notify";
import { addDays, isDay, niceDay, STAFF_ROLES } from "@/lib/hr";
import { has, roleOrAdmin } from "@/lib/roles";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const go = (to: string, msg: string, kind: "ok" | "error" = "ok"): never => {
  const [path, hash] = to.split("#");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`);
};
const refresh = () => { for (const p of ["/hr", "/hr/exits", "/hr/work", "/hr/employees", "/hr/me", "/sales/me", "/trainer/me", "/manager/me", "/accounts/me", "/placement-cell/me", "/operations/me"]) revalidatePath(p); };
async function hrPeople() {
  const { data } = await createAdminClient().from("profiles").select("id, email, role, extra_roles").or(roleOrAdmin("hr")).eq("is_demo", false);
  const hr = (data ?? []).filter((p) => has(p, "hr"));
  return hr.length ? hr : (data ?? []).filter((p) => p.role === "admin");
}

/* ---------- the person leaving ---------- */
export async function resign(form: FormData) {
  const { user, profile } = await requireStaff();
  const here = `${meFor(profile.role)}?s=exit#exit`, today = todayIST(), reason = str(form, "reason").slice(0, 1000), last = str(form, "last_day");
  if (profile.role === "admin") go(here, "Admins can't resign here.", "error");
  if (!reason) go(here, "Add a reason.", "error");
  if (!isDay(last) || last < today || last > addDays(today, 180)) go(here, "Pick the last working day you'd like, within the next 6 months.", "error");
  const db = createAdminClient();
  const { error } = await db.from("resignations").insert({ user_id: user.id, reason, last_day_asked: last, recorded_by: user.id });
  if (error) go(here, error.code === "23505" ? "You've already resigned. HR will get back to you." : error.message, "error");
  const who = profile.full_name || profile.email || "A team member";
  const { data: boss } = profile.reports_to ? await db.from("profiles").select("id, email").eq("id", profile.reports_to).in("role", [...STAFF_ROLES]).maybeSingle() : { data: null };
  const hr = await hrPeople(), lines = [`${who} has resigned. Last working day they'd like: ${niceDay(last)}.`, `Reason: ${reason}`];
  await tell(hr, `Resignation from ${who}`, lines, { label: "Open it", url: `${siteUrl()}/hr/exits` });
  if (boss && !hr.some((h) => h.id === boss.id)) await tell(boss, `Resignation from ${who}`, [lines[0], "HR will accept it and agree the last day."]);
  refresh(); go(here, "Your resignation is with HR. They'll confirm your last working day.");
}

// Withdraw a resignation HR hasn't accepted yet; handover notes and the exit interview once it's accepted
export async function myExit(form: FormData) {
  const { user, profile } = await requireStaff();
  const here = `${meFor(profile.role)}?s=exit#exit`, part = str(form, "part"), db = createAdminClient();
  const { data: r } = await db.from("resignations").select("*").eq("user_id", user.id).in("status", ["submitted", "accepted"]).maybeSingle();
  if (!r) go(here, "There's no open resignation.", "error");
  if (part === "withdraw") {
    if (r!.status !== "submitted") go(here, "HR has accepted it already. Talk to HR to stay on.", "error");
    await db.from("resignations").update({ status: "withdrawn", recorded_by: user.id }).eq("id", r!.id);
    await tell(await hrPeople(), `${profile.full_name || profile.email} withdrew their resignation`, ["They're staying."]);
    refresh(); go(here, "Resignation withdrawn. Glad you're staying!");
  }
  if (r!.status !== "accepted") go(here, "HR hasn't accepted your resignation yet.", "error");
  if (part === "handover") {
    await db.from("resignations").update({ handover_notes: str(form, "handover_notes").slice(0, 3000) || null, recorded_by: user.id }).eq("id", r!.id);
    refresh(); go(here, "Handover notes saved. HR passes them on to whoever takes over.");
  }
  const rating = Number(str(form, "exit_rating")), feedback = str(form, "exit_feedback").slice(0, 2000);
  if (!(rating >= 1 && rating <= 5) || !feedback) go(here, "Pick a rating and tell us what you think.", "error");
  await db.from("resignations").update({ exit_rating: rating, exit_feedback: feedback, exit_at: new Date().toISOString(), recorded_by: user.id }).eq("id", r!.id);
  refresh(); go(here, "Thank you for the feedback.");
}

/* ---------- HR ---------- */
async function load(form: FormData, statuses: string[]) {
  const { user } = await requireHr();
  const id = str(form, "id"), here = `/hr/exits#exit-${id}`;
  const { data: r } = isId(id) ? await createAdminClient().from("resignations").select("*, profiles!resignations_user_id_fkey(id, email, full_name, role)").eq("id", id).maybeSingle() : { data: null };
  if (!r || !statuses.includes(r.status)) go("/hr/exits", "This resignation has moved on. Have a look again.", "error");
  if (r!.user_id === user.id) go(here, "Someone else in HR or an admin handles your own resignation.", "error");
  return { user, r: r!, here, who: r!.profiles?.full_name || r!.profiles?.email || "They" };
}

export async function acceptResignation(form: FormData) {
  const { user, r, here, who } = await load(form, ["submitted"]);
  const last = str(form, "last_day");
  if (!isDay(last) || last < r.created_at.slice(0, 10)) go(here, "Pick the last working day.", "error");
  const db = createAdminClient();
  await db.from("resignations").update({ status: "accepted", last_day: last, note: str(form, "note").slice(0, 300) || null, decided_by: user.id, decided_at: new Date().toISOString(), recorded_by: user.id }).eq("id", r.id);
  await db.from("profiles").update({ employment_status: "notice" }).eq("id", r.user_id);
  if (r.profiles) await tell(r.profiles, "Your resignation was accepted", [`Your last working day is ${niceDay(last)}.`, "Before you go: write handover notes, return company things and tell us about your time here on My HR."],
    { label: "Open My HR", url: `${siteUrl()}${meFor(r.profiles.role)}#exit` });
  refresh(); go(here, `Accepted. ${who} is serving notice until ${niceDay(last)}.`);
}

// They're staying (or the resignation was a mistake): back to active
export async function cancelResignation(form: FormData) {
  const { user, r, here } = await load(form, ["submitted", "accepted"]);
  if (r.access_removed) go(here, "Their access was removed already: an admin adds them back on the Team page first.", "error");
  const db = createAdminClient();
  await db.from("resignations").update({ status: "withdrawn", note: str(form, "note").slice(0, 300) || r.note, recorded_by: user.id }).eq("id", r.id);
  if (r.status === "accepted") await db.from("profiles").update({ employment_status: "active" }).eq("id", r.user_id);
  if (r.profiles) await tell(r.profiles, "Your resignation was withdrawn", ["HR marked your resignation as withdrawn: you're staying on."]);
  refresh(); go(here.split("#")[0], "Marked as withdrawn.");
}

export async function saveExit(form: FormData) {
  const { user, r, here } = await load(form, ["accepted"]);
  const to = str(form, "handover_to"), amount = str(form, "settlement_amount"), on = str(form, "settled_on"), last = str(form, "last_day");
  const db = createAdminClient();
  if (to && !(isId(to) && (await db.from("profiles").select("id").eq("id", to).in("role", [...STAFF_ROLES]).maybeSingle()).data)) go(here, "Pick who takes over from the team.", "error");
  if (amount && !(Number(amount) >= 0)) go(here, "Enter the settlement in rupees.", "error");
  if ((on && !isDay(on)) || (last && !isDay(last))) go(here, "Check the dates.", "error");
  const { error } = await db.from("resignations").update({
    last_day: last || r.last_day, handover_to: to || null, handover_done: form.get("handover_done") === "on", assets: str(form, "assets").slice(0, 500) || null, assets_returned: form.get("assets_returned") === "on",
    settlement_amount: amount ? Math.round(Number(amount) * 100) : null, settlement_note: str(form, "settlement_note").slice(0, 300) || null, settled_on: on || null, recorded_by: user.id,
  }).eq("id", r.id);
  if (error) go(here, error.message, "error");
  refresh(); go(here, "Checklist saved.");
}

// Takes them off the team the way Admin → Team does: their account becomes a plain student account, so no staff pages.
export async function removeAccess(form: FormData) {
  const { user, r, here, who } = await load(form, ["accepted"]);
  if (r.profiles?.role === "admin") go(here, "An admin's access is changed on the Team page by another admin.", "error");
  const db = createAdminClient();
  await db.from("profiles").update({ role: "student", extra_roles: [] }).eq("id", r.user_id).in("role", ["manager", "counsellor", "trainer", "hr", "accounts", "placement", "operations"]);
  await db.from("resignations").update({ access_removed: true, recorded_by: user.id }).eq("id", r.id);
  revalidatePath("/admin/team"); refresh(); go(here, `${who} no longer has access to the team pages.`);
}

export async function closeExit(form: FormData) {
  const { user, r, here, who } = await load(form, ["accepted"]);
  const left = [!r.handover_done && "handover", !r.assets_returned && "assets", !r.settled_on && "final settlement", !r.access_removed && "removing access"].filter(Boolean);
  if (left.length) go(here, `Still to do: ${left.join(", ")}.`, "error");
  await createAdminClient().from("resignations").update({ status: "done", recorded_by: user.id }).eq("id", r.id);
  refresh(); go("/hr/exits#past", `${who}'s exit is complete.`);
}
