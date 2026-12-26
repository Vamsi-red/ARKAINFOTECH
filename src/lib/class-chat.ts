import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { classOn } from "@/lib/lms-core";

// Who may use a class's chat: students in its batch (with access), the batch's trainer and admins.
// mod: may remove anyone's message. on: the class is on, so messages can be sent.
export async function chatAccess(id: string) {
  const { user, profile } = await getSession();
  if (!user || !profile || !/^[0-9a-f-]{36}$/.test(id)) return null;
  const sb = await createClient();
  const { data: s } = await sb.from("class_sessions").select("batch_id, starts_at, minutes, cancelled_at").eq("id", id).maybeSingle();
  if (!s) return null;
  const [{ data: trainer }, { data: student }] = await Promise.all([sb.rpc("trains_batch", { b: s.batch_id }), sb.rpc("in_batch", { b: s.batch_id })]);
  const admin = profile.role === "admin";
  if (!admin && !trainer && !student) return null;
  return { batch: s.batch_id, me: profile.id, mod: admin || !!trainer, on: classOn(s, Date.now()) };
}
