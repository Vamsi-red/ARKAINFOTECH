import "server-only";
import { createAdminClient } from "./supabase/admin";
import { sendEmail, siteUrl } from "./email";

export type Note = { user_id: string; title: string; body?: string | null; url?: string | null; key?: string };
type Who = { id: string; email: string | null };

// Adds notifications to people's bells. A row whose key was used before is skipped (daily alerts run safely twice).
// Returns who got a new one.
export async function notify(rows: Note[]): Promise<string[]> {
  if (!rows.length) return [];
  const { data } = await createAdminClient().from("notifications")
    .upsert(rows.map((r) => ({ ...r, title: r.title.slice(0, 300), body: r.body?.slice(0, 1000) ?? null, url: r.url ?? null })), { onConflict: "key", ignoreDuplicates: true })
    .select("user_id");
  return (data ?? []).map((r) => r.user_id);
}

// The bell plus an email: what staff alerts go through. One email to everyone listed, as before.
export async function tell(to: Who | Who[], subject: string, lines: string[], cta?: { label: string; url: string }) {
  const list = Array.isArray(to) ? to : [to], site = siteUrl();
  const url = cta?.url.startsWith(`${site}/`) ? cta.url.slice(site.length) : null;
  await notify(list.map((p) => ({ user_id: p.id, title: subject, body: lines.join(" ").slice(0, 300), url })));
  const emails = list.map((p) => p.email).filter((e): e is string => !!e);
  if (emails.length) await sendEmail(emails.length === 1 ? emails[0] : emails, subject, lines, cta);
}
