import "server-only";
import { createHash } from "crypto";

// Bunny Stream: lesson videos uploaded from the browser. Bunny makes 240p–1080p copies and its player switches between them
// to suit the connection. Needs BUNNY_LIBRARY_ID and BUNNY_API_KEY (the library's Stream API key); BUNNY_TOKEN_KEY (the
// library's token authentication key) makes play links expire. Without the first two, the upload option doesn't show.
const API = "https://video.bunnycdn.com/library";
// trimmed: a key pasted with a space or line break would sign links Bunny refuses (403)
const env = () => ({ lib: (process.env.BUNNY_LIBRARY_ID ?? "").trim(), key: (process.env.BUNNY_API_KEY ?? "").trim(), token: (process.env.BUNNY_TOKEN_KEY ?? "").trim() });
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const bunnyOn = () => !!env().lib && !!env().key;
export const isBunnyId = (v: string) => /^[0-9a-f-]{36}$/.test(v);

// A new, empty video in the library; the browser then uploads the file into it (uploadAuth).
export async function createVideo(title: string): Promise<string | null> {
  const { lib, key } = env();
  const r = await fetch(`${API}/${lib}/videos`, { method: "POST", headers: { AccessKey: key, accept: "application/json", "content-type": "application/json" }, body: JSON.stringify({ title: title.slice(0, 200) || "Lesson video" }) }).catch(() => null);
  if (!r?.ok) return null;
  const guid = ((await r.json().catch(() => ({}))) as { guid?: string }).guid ?? "";
  return isBunnyId(guid) ? guid : null;
}

// What the browser needs to upload into that video (tus), signed so the API key never leaves the server. Valid for a day.
export function uploadAuth(videoId: string) {
  const { lib, key } = env(), expires = Math.floor(Date.now() / 1000) + 86400;
  return { libraryId: lib, videoId, expires, signature: sha(lib + key + expires + videoId) };
}

// Removing a lesson removes its video from Bunny too, so it stops costing storage.
export async function deleteVideo(id: string | null | undefined) {
  const { lib, key } = env();
  if (!id || !isBunnyId(id) || !lib || !key) return;
  await fetch(`${API}/${lib}/videos/${id}`, { method: "DELETE", headers: { AccessKey: key } }).catch(() => null);
}

// The player link. With token authentication on in the library, it works for 6 hours (a fresh one comes with every page load).
export function embedUrl(id: string) {
  const { lib, token } = env(), base = `https://player.mediadelivery.net/embed/${lib}/${id}?autoplay=false&preload=true&showSpeed=true&playsinline=true`;
  if (!token) return base;
  const expires = Math.floor(Date.now() / 1000) + 6 * 3600;
  return `${base}&token=${sha(token + id + expires)}&expires=${expires}`;
}
