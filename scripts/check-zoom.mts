// Zoom meetings for classes (src/lib/zoom.ts) against a fake Zoom: the requests it sends and how it reads the answers.
import assert from "node:assert/strict";
process.env.ZOOM_ACCOUNT_ID = "acc1"; process.env.ZOOM_CLIENT_ID = "cid"; process.env.ZOOM_CLIENT_SECRET = "sec";
const calls: { url: string; init: RequestInit }[] = [];
let tokens = 0;
globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
  calls.push({ url, init });
  const json = (status: number, body: unknown) => new Response(status === 204 ? null : JSON.stringify(body), { status });
  if (url.startsWith("https://zoom.us/oauth/token")) { tokens++; return json(200, { access_token: "tok", expires_in: 3599 }); }
  if (url.endsWith("/users/me/meetings")) return json(201, { id: 85746065432, join_url: "https://us05web.zoom.us/j/85746065432?pwd=x", start_url: "https://zoom.us/s/1?zak=y" });
  if (url.endsWith("/meetings/85746065432") && init.method === "DELETE") return json(204, null);
  if (url.endsWith("/meetings/85746065432")) return json(200, { start_url: "https://zoom.us/s/85746065432?zak=fresh" });
  if (url.endsWith("/meetings/1")) return json(404, { code: 3001, message: "Meeting does not exist" });
  return json(500, {});
}) as typeof fetch;
const z = await import("../src/lib/zoom.ts");
assert.equal(z.zoomOn(), true);
const m = await z.createMeeting("DevOps: Docker basics", "2027-01-05T13:30:00.000Z", 90);
assert.deepEqual(m, { id: "85746065432", joinUrl: "https://us05web.zoom.us/j/85746065432?pwd=x" });
const tok = calls[0];
assert.equal(tok.url, "https://zoom.us/oauth/token?grant_type=account_credentials&account_id=acc1");
assert.equal((tok.init.headers as Record<string, string>).Authorization, `Basic ${Buffer.from("cid:sec").toString("base64")}`);
const body = JSON.parse(String(calls[1].init.body));
assert.equal(body.type, 2); assert.equal(body.start_time, "2027-01-05T13:30:00Z"); assert.equal(body.duration, 90); assert.equal(body.timezone, "Asia/Kolkata");
assert.equal((calls[1].init.headers as Record<string, string>).Authorization, "Bearer tok");
assert.equal(await z.startUrl("85746065432"), "https://zoom.us/s/85746065432?zak=fresh");
assert.equal(await z.startUrl("1"), null);          // gone: no start link, the caller falls back to the plain link
await z.deleteMeeting("85746065432");
await z.deleteMeeting("1");                          // already gone: fine
assert.equal(tokens, 1, "the token is reused");
process.env.ZOOM_CLIENT_SECRET = ""; assert.equal(z.zoomOn(), false);
console.log("zoom checks passed");
