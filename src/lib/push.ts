import "server-only";
import webpush from "web-push";
import { createAdminClient } from "./supabase/admin";

// Phone/desktop push for bell notifications (students who turned it on in Notifications). No-op until the VAPID keys are set.
const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
if (pub && priv) webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:support@arkainfotech.online", pub, priv);

export async function pushTo(rows: { user_id: string; title: string; body?: string | null; url?: string | null }[]) {
  if (!pub || !priv || !rows.length) return;
  const db = createAdminClient();
  const { data: subs } = await db.from("push_subscriptions").select("endpoint, user_id, p256dh, auth").in("user_id", [...new Set(rows.map((r) => r.user_id))]);
  if (!subs?.length) return;
  const gone: string[] = [];
  await Promise.all(subs.flatMap((s) => rows.filter((r) => r.user_id === s.user_id).map((r) =>
    webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: r.title.slice(0, 120), body: r.body?.slice(0, 200) ?? "", url: r.url ?? "/portal/notifications" }), { TTL: 86400 })
      .catch((e: { statusCode?: number }) => { if (e.statusCode === 404 || e.statusCode === 410) gone.push(s.endpoint); else console.error("push", e.statusCode); }))));
  if (gone.length) await db.from("push_subscriptions").delete().in("endpoint", gone); // unsubscribed or expired
}
