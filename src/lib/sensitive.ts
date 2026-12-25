import "server-only";
import { createClient } from "./supabase/server";
import { createAdminClient } from "./supabase/admin";
import { getSession } from "./auth";
import { FRESH_MINUTES, type ViewKind } from "./sensitive-core";
export * from "./sensitive-core";

// Did they actually sign in (password, Google or an email link) within the last hour? The session token keeps that time
// through refreshes, so staying signed in for days doesn't count.
export async function signedInRecently() {
  const { data } = await (await createClient()).auth.getClaims();
  const amr = (data?.claims?.amr ?? []) as { timestamp?: number }[];
  const last = Math.max(0, ...amr.map((a) => a.timestamp ?? 0));
  return Date.now() / 1000 - last < FRESH_MINUTES * 60;
}

// Record that the signed-in person opened someone else's sensitive data (their own is never logged).
export async function logView(kind: ViewKind, subject: string | null, ref?: string) {
  const { user } = await getSession();
  if (!user || (subject && subject === user.id)) return;
  await createAdminClient().from("sensitive_views").insert({ viewer_id: user.id, subject_id: subject, kind, ref: ref?.slice(0, 200) ?? null });
}
