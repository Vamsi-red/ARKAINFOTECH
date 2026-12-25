import "server-only";
import { pushTo } from "./push";
import { createAdminClient } from "./supabase/admin";
import { sendEmail, siteUrl } from "./email";
import { niceDay } from "./hr";

export type Note = { user_id: string; title: string; body?: string | null; url?: string | null; key?: string };
type Who = { id: string; email: string | null };

// Adds notifications to people's bells. A row whose key was used before is skipped (daily alerts run safely twice).
// Returns who got a new one.
export async function notify(rows: Note[]): Promise<string[]> {
  if (!rows.length) return [];
  const { data } = await createAdminClient().from("notifications")
    .upsert(rows.map((r) => ({ ...r, title: r.title.slice(0, 300), body: r.body?.slice(0, 1000) ?? null, url: r.url ?? null })), { onConflict: "key", ignoreDuplicates: true })
    .select("user_id");
  const fresh = (data ?? []).map((r) => r.user_id);
  await pushTo(rows.filter((r) => fresh.includes(r.user_id))).catch((e) => console.error("push", e)); // only new bells (a re-run's skipped keys don't push again)
  return fresh;
}

// The bell plus an email: what staff alerts go through. One email to everyone listed, as before.
export async function tell(to: Who | Who[], subject: string, lines: string[], cta?: { label: string; url: string }) {
  const list = Array.isArray(to) ? to : [to], site = siteUrl();
  const url = cta?.url.startsWith(`${site}/`) ? cta.url.slice(site.length) : null;
  await notify(list.map((p) => ({ user_id: p.id, title: subject, body: lines.join(" ").slice(0, 300), url })));
  // Their settings: people who turned email alerts off get the bell only.
  const { data: off } = await createAdminClient().from("profiles").select("id").in("id", list.map((p) => p.id)).eq("email_alerts", false);
  const emails = list.filter((p) => !off?.some((o) => o.id === p.id)).map((p) => p.email).filter((e): e is string => !!e);
  if (emails.length) await sendEmail(emails.length === 1 ? emails[0] : emails, subject, lines, cta);
}

// Students just put into a batch: "you're in" with dates, schedule and the group link. Their trainer hears who joined.
export async function welcomeToBatch(studentIds: string[], batchId: string) {
  if (!studentIds.length) return;
  const db = createAdminClient();
  const [{ data: b }, { data: people }] = await Promise.all([
    db.from("batches").select("name, starts_on, schedule, group_url, courses(title, slug), profiles!batches_trainer_id_fkey(id, email, role)").eq("id", batchId).maybeSingle(),
    db.from("profiles").select("full_name, email").in("id", studentIds),
  ]);
  if (!b) return;
  for (const p of people ?? []) {
    await sendEmail(p.email ?? "", `You're in: ${b.courses?.title ?? b.name} batch`, [
      `Hi ${p.full_name?.split(" ")[0] || "there"},`,
      `You've been added to the batch “${b.name}”${b.starts_on ? `, starting ${niceDay(b.starts_on)}` : ""}${b.schedule ? ` (${b.schedule})` : ""}.`,
      ...(b.group_url ? [`Join the batch group for class updates: ${b.group_url}`] : []),
      "Your classes, recordings and materials will appear in the student portal.",
    ], { label: "Open my course", url: `${siteUrl()}/portal/courses/${b.courses?.slug ?? ""}` });
  }
  const t = b.profiles;
  if (t && people?.length) {
    const names = people.map((p) => p.full_name || p.email || "A student");
    const area = t.role === "admin" ? "/admin" : "/trainer";
    await tell(t, `${names.length === 1 ? "New student" : `${names.length} new students`} in ${b.name}`,
      [`${names.join(", ")} joined your batch “${b.name}” (${b.courses?.title ?? "course"}).`], { label: "Open the batch", url: `${siteUrl()}${area}/batches/${batchId}` });
  }
}
