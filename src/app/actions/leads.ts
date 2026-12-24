"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireLeadsWrite } from "@/lib/auth";
import { cleanLostNote, isLostReason, LOST_NOTE } from "@/lib/lost";
import { createClient } from "@/lib/supabase/server";
import { emailConfigured, sendEmail } from "@/lib/email";
import { isStage, STAGE_LABEL as L, type Stage as S } from "@/lib/stages";
import { PRIORITY, type Priority } from "@/lib/work";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const stamp = (who: string, text: string) =>
  `[${new Date().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })} · ${who}] ${text}`;

// Lead page: email the lead from Arka's address, with replies going to whoever sent it. Logged in the lead's notes.
// The address is the lead's own (read through RLS, so only someone who can see the lead can email it).
export async function emailLead(form: FormData) {
  const { profile, base } = await requireLeadsWrite();
  const id = str(form, "id"), here = `${base}/enquiries/${id}`;
  if (!isId(id)) redirect(`${base}/enquiries`);
  const subject = str(form, "subject").slice(0, 150), body = str(form, "body").slice(0, 5000);
  const sb = await createClient();
  const { data: e } = await sb.from("enquiries").select("email, notes").eq("id", id).maybeSingle();
  if (!e) redirect(`${base}/enquiries`);
  const fail = (m: string) => redirect(`${here}?error=${encodeURIComponent(m)}#message`);
  if (!e.email) fail("This lead has no email address.");
  if (!subject || !body) fail("Write a subject and a message.");
  if (!emailConfigured()) fail("Email isn't set up on this server.");
  if (!(await sendEmail(e.email!, subject, body.split(/\n+/).map((l) => l.trim()).filter(Boolean), undefined, profile.email ?? undefined))) fail("The email couldn't be sent. Try again in a minute.");
  await sb.from("enquiries").update({ notes: [stamp(profile.full_name || "Admin", `Emailed “${subject}” to ${e.email}`), e.notes].filter(Boolean).join("\n").slice(0, 20000) }).eq("id", id);
  revalidatePath(here);
  redirect(`${here}?ok=${encodeURIComponent(`Email sent to ${e.email}.`)}#message`);
}

// Board drag-and-drop: move a lead to another stage (closing needs a reason).
export async function moveLead(id: string, status: string, reason?: string, other?: string) {
  const { profile } = await requireLeadsWrite();
  if (!isId(id) || !isStage(status) || (status === "closed" && !isLostReason(reason))) return { ok: false };
  const sb = await createClient();
  const { data: cur } = await sb.from("enquiries").select("status, notes").eq("id", id).single();
  if (!cur || cur.status === status) return { ok: true };
  const why = reason === "other" ? cleanLostNote(other) : "";
  const log = stamp(profile.full_name || "Admin", `Moved ${L[cur.status]} → ${L[status]}${status === "closed" ? ` (${reason})` : ""}${why ? ` · ${LOST_NOTE}${why}` : ""}`);
  await sb.from("enquiries").update({ status, lost_reason: status === "closed" && isLostReason(reason) ? reason : null, notes: [log, cur.notes].filter(Boolean).join("\n").slice(0, 20000) }).eq("id", id);
  revalidatePath("/admin/enquiries"); revalidatePath("/sales/enquiries");
  return { ok: true };
}

// Lead page: stage, owner, priority, expected fee, follow-up date (+ optional note) in one save.
export async function saveLead(form: FormData) {
  const { profile, base } = await requireLeadsWrite();
  const id = str(form, "id"), here = `${base}/enquiries/${id}`;
  if (!isId(id)) redirect(`${base}/enquiries`);
  const status = str(form, "status") as S;
  const owner = str(form, "owner_id");
  const follow = str(form, "next_follow_up"), priority = str(form, "priority") || "normal", fee = str(form, "expected");
  const expected = fee === "" ? null : Math.round(Number(fee) * 100); // ₹ typed, paise stored; empty = the course fee
  if (!isStage(status) || !(priority in PRIORITY) || (expected !== null && !(Number.isFinite(expected) && expected >= 0 && expected <= 1e9)) || (owner && !isId(owner)) || (follow && !/^\d{4}-\d{2}-\d{2}$/.test(follow)))
    redirect(`${here}?error=${encodeURIComponent("Please check the fields")}`);
  const reason = str(form, "lost_reason");
  if (status === "closed" && !isLostReason(reason)) redirect(`${here}?error=${encodeURIComponent("Pick why this lead was lost before closing it.")}`);
  const sb = await createClient();
  const { data: cur } = await sb.from("enquiries").select("status, owner_id, next_follow_up, notes, lost_reason, priority, expected_amount").eq("id", id).single();
  if (!cur) redirect(`${base}/enquiries`);
  const who = profile.full_name || "Admin";
  const changes: string[] = [];
  if (cur.status !== status) changes.push(`Moved ${L[cur.status]} → ${L[status]}`);
  if (cur.priority !== priority) changes.push(`Priority: ${PRIORITY[priority as Priority][0]}`);
  if (cur.expected_amount !== expected) changes.push(expected === null ? "Expected fee cleared" : `Expected fee ₹${(expected / 100).toLocaleString("en-IN")}`);
  if ((cur.owner_id ?? "") !== owner) changes.push(owner ? "Changed owner" : "Removed owner");
  if ((cur.next_follow_up ?? "") !== follow) changes.push(follow ? `Follow-up set for ${follow}` : "Follow-up cleared");
  const why = reason === "other" ? cleanLostNote(form.get("lost_note")) : "";
  if (status === "closed" && (cur.lost_reason !== reason || why)) changes.push(why ? `${LOST_NOTE}${why}` : `Lost reason: ${reason}`);
  const note = str(form, "note").slice(0, 2000);
  if (note) changes.push(note);
  const log = changes.length ? stamp(who, changes.join(" · ")) : "";
  await sb.from("enquiries").update({
    status, owner_id: owner || null, next_follow_up: follow || null, priority, expected_amount: expected, lost_reason: status === "closed" && isLostReason(reason) ? reason : null,
    notes: [log, cur.notes].filter(Boolean).join("\n").slice(0, 20000) || null,
  }).eq("id", id);
  revalidatePath(`${base}/enquiries`);
  redirect(`${here}?ok=${encodeURIComponent("Lead saved.")}`);
}

// Leads list: act on many selected leads at once.
export async function bulkLeads(form: FormData) {
  const { profile, base, isAdmin } = await requireLeadsWrite();
  const ids = form.getAll("ids").map(String).filter(isId).slice(0, 200);
  const op = str(form, "op"), back = str(form, "back").startsWith(`${base}/enquiries`) ? str(form, "back") : `${base}/enquiries?view=list`;
  const done = (msg: string, kind = "ok"): never => redirect(`${back}${back.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);
  if (!ids.length) done("Tick at least one lead first.", "error");
  if (op === "whatsapp") redirect(`${base}/enquiries/whatsapp?ids=${ids.join(",")}&t=${encodeURIComponent(str(form, "template"))}`);
  if ((op === "export" || op === "delete") && !isAdmin) done("Only admins can export or delete leads.", "error");
  if (op === "export") redirect(`/admin/enquiries/export?ids=${ids.join(",")}`);
  const sb = await createClient();
  const who = profile.full_name || "Admin";
  if (op === "delete") {
    const { error } = await sb.from("enquiries").delete().in("id", ids);
    if (error) done(error.message, "error");
    revalidatePath(`${base}/enquiries`);
    done(`${ids.length} lead${ids.length === 1 ? "" : "s"} deleted.`);
  }
  const { data: cur } = await sb.from("enquiries").select("id, status, notes, owner_id, next_follow_up").in("id", ids);
  let patch: { status?: S; owner_id?: string | null; next_follow_up?: string | null; lost_reason?: string | null } = {}, text = "";
  if (op === "stage") {
    const s = str(form, "stage") as S, why = str(form, "lost_reason"); // checked just below
    if (!isStage(s)) done("Pick a stage.", "error");
    if (s === "closed" && !isLostReason(why)) done("Pick why these leads were lost.", "error");
    const other = s === "closed" && why === "other" ? cleanLostNote(form.get("lost_note")) : "";
    patch = { status: s, lost_reason: s === "closed" ? why : null }; text = `Moved to ${L[s]}${s === "closed" ? ` (${why})` : ""} (bulk)${other ? ` · ${LOST_NOTE}${other}` : ""}`;
  } else if (op === "owner") {
    const o = str(form, "owner");
    if (o && !isId(o)) done("Pick an owner.", "error");
    patch = { owner_id: o || null }; text = o ? "Owner changed (bulk)" : "Owner removed (bulk)";
  } else if (op === "followup") {
    const d = str(form, "follow_up");
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) done("Pick a date.", "error");
    patch = { next_follow_up: d || null }; text = d ? `Follow-up set for ${d} (bulk)` : "Follow-up cleared (bulk)";
  } else done("Pick an action.", "error");
  const log = stamp(who, text);
  const res = await Promise.all((cur ?? []).map((r) => sb.from("enquiries").update({ ...patch, notes: [log, r.notes].filter(Boolean).join("\n").slice(0, 20000) }).eq("id", r.id)));
  const failed = res.find((r) => r.error);
  if (failed) done(failed.error!.message, "error");
  revalidatePath(`${base}/enquiries`);
  done(`${cur?.length ?? 0} lead${cur?.length === 1 ? "" : "s"} updated.`);
}
