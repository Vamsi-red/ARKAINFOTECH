"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminWrite } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const STATUSES = ["new", "contacted", "interested", "enrolled", "closed"] as const;
type S = (typeof STATUSES)[number];
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const stamp = (who: string, text: string) =>
  `[${new Date().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })} · ${who}] ${text}`;

// Board drag-and-drop: move a lead to another stage.
export async function moveLead(id: string, status: string) {
  const { profile } = await requireAdminWrite();
  if (!isId(id) || !STATUSES.includes(status as S)) return { ok: false };
  const sb = await createClient();
  const { data: cur } = await sb.from("enquiries").select("status, notes").eq("id", id).single();
  if (!cur || cur.status === status) return { ok: true };
  const log = stamp(profile.full_name || "Admin", `Moved ${cur.status} → ${status}`);
  await sb.from("enquiries").update({ status: status as S, notes: [log, cur.notes].filter(Boolean).join("\n").slice(0, 20000) }).eq("id", id);
  revalidatePath("/admin/enquiries");
  return { ok: true };
}

// Lead page: status, owner, follow-up date (+ optional note) in one save.
export async function saveLead(form: FormData) {
  const { profile } = await requireAdminWrite();
  const id = str(form, "id"), here = `/admin/enquiries/${id}`;
  if (!isId(id)) redirect("/admin/enquiries");
  const status = str(form, "status") as S;
  const owner = str(form, "owner_id");
  const follow = str(form, "next_follow_up");
  if (!STATUSES.includes(status) || (owner && !isId(owner)) || (follow && !/^\d{4}-\d{2}-\d{2}$/.test(follow)))
    redirect(`${here}?error=${encodeURIComponent("Please check the fields")}`);
  const sb = await createClient();
  const { data: cur } = await sb.from("enquiries").select("status, owner_id, next_follow_up, notes").eq("id", id).single();
  if (!cur) redirect("/admin/enquiries");
  const who = profile.full_name || "Admin";
  const changes: string[] = [];
  if (cur.status !== status) changes.push(`Moved ${cur.status} → ${status}`);
  if ((cur.owner_id ?? "") !== owner) changes.push(owner ? "Changed owner" : "Removed owner");
  if ((cur.next_follow_up ?? "") !== follow) changes.push(follow ? `Follow-up set for ${follow}` : "Follow-up cleared");
  const note = str(form, "note").slice(0, 2000);
  if (note) changes.push(note);
  const log = changes.length ? stamp(who, changes.join(" · ")) : "";
  await sb.from("enquiries").update({
    status, owner_id: owner || null, next_follow_up: follow || null,
    notes: [log, cur.notes].filter(Boolean).join("\n").slice(0, 20000) || null,
  }).eq("id", id);
  revalidatePath("/admin/enquiries");
  redirect(`${here}?ok=${encodeURIComponent("Lead saved.")}`);
}

// Leads list: act on many selected leads at once.
export async function bulkLeads(form: FormData) {
  const { profile } = await requireAdminWrite();
  const ids = form.getAll("ids").map(String).filter(isId).slice(0, 200);
  const op = str(form, "op"), back = str(form, "back").startsWith("/admin/enquiries") ? str(form, "back") : "/admin/enquiries?view=list";
  const done = (msg: string, kind = "ok"): never => redirect(`${back}${back.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);
  if (!ids.length) done("Tick at least one lead first.", "error");
  if (op === "whatsapp") redirect(`/admin/enquiries/whatsapp?ids=${ids.join(",")}&t=${encodeURIComponent(str(form, "template"))}`);
  if (op === "export") redirect(`/admin/enquiries/export?ids=${ids.join(",")}`);
  const sb = await createClient();
  const who = profile.full_name || "Admin";
  if (op === "delete") {
    const { error } = await sb.from("enquiries").delete().in("id", ids);
    if (error) done(error.message, "error");
    revalidatePath("/admin/enquiries");
    done(`${ids.length} lead${ids.length === 1 ? "" : "s"} deleted.`);
  }
  const { data: cur } = await sb.from("enquiries").select("id, status, notes, owner_id, next_follow_up").in("id", ids);
  let patch: { status?: S; owner_id?: string | null; next_follow_up?: string | null } = {}, text = "";
  if (op === "stage") {
    const s = str(form, "stage");
    if (!STATUSES.includes(s as S)) done("Pick a stage.", "error");
    patch = { status: s as S }; text = `Moved to ${s} (bulk)`;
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
  revalidatePath("/admin/enquiries");
  done(`${cur?.length ?? 0} lead${cur?.length === 1 ? "" : "s"} updated.`);
}
