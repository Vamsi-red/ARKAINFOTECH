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
