import "server-only";

// Zoom meetings for classes, through a Server-to-Server OAuth app on the company's Zoom account.
// Off until ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET are set. Meetings belong to ZOOM_HOST (a Zoom user's
// email on that account; default: the account owner). The trainer starts a class through a fresh start link, which makes
// them the host without a Zoom login of their own; we never store that link.
// ponytail: one Zoom host for every class, so only one class can be live at a time and Zoom allows about 100 new
// meetings a day per host. Two classes at once needs a Zoom user (licence) per trainer: ZOOM_HOST per batch.
const env = () => ({ account: process.env.ZOOM_ACCOUNT_ID, id: process.env.ZOOM_CLIENT_ID, secret: process.env.ZOOM_CLIENT_SECRET });
export const zoomOn = () => { const e = env(); return !!(e.account && e.id && e.secret); };

let cached: { token: string; until: number } | null = null;
async function token() {
  if (cached && cached.until > Date.now()) return cached.token;
  const e = env();
  const r = await fetch(`https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(e.account ?? "")}`, {
    method: "POST", headers: { Authorization: `Basic ${Buffer.from(`${e.id}:${e.secret}`).toString("base64")}` }, cache: "no-store",
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Zoom sign-in failed: ${j.reason || j.error || r.status}`);
  cached = { token: j.access_token, until: Date.now() + (Number(j.expires_in) || 3600) * 1000 - 60_000 };
  return cached.token;
}

async function zoom(path: string, init: RequestInit = {}) {
  const r = await fetch(`https://api.zoom.us/v2${path}`, { ...init, cache: "no-store", headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" } });
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`Zoom: ${j.message || r.status}`), { status: r.status });
  return j;
}

// A scheduled meeting for one class: anyone with the link joins once the trainer has started it.
export async function createMeeting(topic: string, startsAt: string, minutes: number) {
  const host = encodeURIComponent(process.env.ZOOM_HOST || "me");
  const m = await zoom(`/users/${host}/meetings`, { method: "POST", body: JSON.stringify({
    topic: topic.slice(0, 200), type: 2, start_time: new Date(startsAt).toISOString().replace(/\.\d{3}Z$/, "Z"), duration: minutes, timezone: "Asia/Kolkata",
    settings: { join_before_host: false, waiting_room: false, mute_upon_entry: true, host_video: true, participant_video: false },
  }) });
  return { id: String(m.id), joinUrl: String(m.join_url) };
}

// A fresh host link (Zoom's expire after about two hours). Null when the meeting is gone.
export async function startUrl(id: string): Promise<string | null> {
  try { return (await zoom(`/meetings/${id}`))?.start_url ?? null; } catch { return null; }
}

// Best effort: a meeting that's already gone is fine.
export async function deleteMeeting(id: string) {
  try { await zoom(`/meetings/${id}`, { method: "DELETE" }); } catch (e) { if ((e as { status?: number }).status !== 404) console.error(e); }
}
