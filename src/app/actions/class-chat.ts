"use server";
import { createAdminClient } from "@/lib/supabase/admin";
import { chatAccess } from "@/lib/class-chat";

// Class chat, called from the chat box. Sending only while the class is on.
export async function sendClassMessage(id: string, body: string) {
  const a = await chatAccess(id);
  if (!a) return { error: "You can't post in this class." };
  if (!a.on) return { error: "The chat is open only while the class is on." };
  const text = String(body ?? "").trim().slice(0, 1000);
  if (!text) return { error: "Write a message first." };
  const { error } = await createAdminClient().from("class_messages").insert({ session_id: id, author_id: a.me, body: text });
  return error ? { error: "Could not send. Please try again." } : {};
}
// The trainer or an admin removes any message; others only their own.
export async function removeClassMessage(id: string, messageId: string) {
  const a = await chatAccess(id);
  if (!a || !/^[0-9a-f-]{36}$/.test(messageId)) return { error: "Could not remove it." };
  let q = createAdminClient().from("class_messages").delete().eq("id", messageId).eq("session_id", id);
  if (!a.mod) q = q.eq("author_id", a.me);
  await q;
  return {};
}
