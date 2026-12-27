import "server-only";

// Google Meet links for classes, made by one Google account (the company's) through the Meet API.
// Off until GOOGLE_MEET_CLIENT_ID, GOOGLE_MEET_CLIENT_SECRET and GOOGLE_MEET_REFRESH_TOKEN are set: the refresh token is
// that account's one-time "allow" (scope meetings.space.created). Links are open: anyone with the link joins without
// waiting to be let in, and they aren't tied to a time, so there's nothing to delete when a class is cancelled.
const env = () => ({ id: process.env.GOOGLE_MEET_CLIENT_ID, secret: process.env.GOOGLE_MEET_CLIENT_SECRET, refresh: process.env.GOOGLE_MEET_REFRESH_TOKEN });
export const meetOn = () => { const e = env(); return !!(e.id && e.secret && e.refresh); };

let cached: { token: string; until: number } | null = null;
async function token() {
  if (cached && cached.until > Date.now()) return cached.token;
  const e = env();
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", cache: "no-store",
    body: new URLSearchParams({ client_id: e.id ?? "", client_secret: e.secret ?? "", refresh_token: e.refresh ?? "", grant_type: "refresh_token" }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Google sign-in failed: ${j.error_description || j.error || r.status}`);
  cached = { token: j.access_token, until: Date.now() + (Number(j.expires_in) || 3600) * 1000 - 60_000 };
  return cached.token;
}

// A new Meet link, e.g. https://meet.google.com/abc-mnop-xyz
export async function newMeetLink(): Promise<string> {
  const r = await fetch("https://meet.googleapis.com/v2/spaces", { method: "POST", cache: "no-store",
    headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" }, body: JSON.stringify({ config: { accessType: "OPEN" } }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.meetingUri) throw new Error(`Google Meet: ${j.error?.message || r.status}`);
  return String(j.meetingUri);
}
