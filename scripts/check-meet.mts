// Google Meet links for classes (src/lib/meet.ts) against a fake Google: the requests it sends and how it reads the answers.
import assert from "node:assert/strict";
process.env.GOOGLE_MEET_CLIENT_ID = "cid"; process.env.GOOGLE_MEET_CLIENT_SECRET = "sec"; process.env.GOOGLE_MEET_REFRESH_TOKEN = "ref";
const calls: { url: string; init: RequestInit }[] = [];
let tokens = 0, fail = false;
globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
  calls.push({ url, init });
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  if (url === "https://oauth2.googleapis.com/token") { tokens++; return json(200, { access_token: "tok", expires_in: 3599 }); }
  if (url === "https://meet.googleapis.com/v2/spaces") return fail ? json(403, { error: { message: "Request had insufficient authentication scopes." } }) : json(200, { name: "spaces/jQCFfuBOdN5z", meetingUri: "https://meet.google.com/abc-mnop-xyz", meetingCode: "abc-mnop-xyz" });
  return json(500, {});
}) as typeof fetch;
const m = await import("../src/lib/meet.ts");
assert.equal(m.meetOn(), true);
assert.equal(await m.newMeetLink(), "https://meet.google.com/abc-mnop-xyz");
const tok = new URLSearchParams(String(calls[0].init.body));
assert.deepEqual(Object.fromEntries(tok), { client_id: "cid", client_secret: "sec", refresh_token: "ref", grant_type: "refresh_token" });
assert.equal((calls[1].init.headers as Record<string, string>).Authorization, "Bearer tok");
assert.deepEqual(JSON.parse(String(calls[1].init.body)), { config: { accessType: "OPEN" } }); // anyone with the link joins without knocking
await m.newMeetLink();
assert.equal(tokens, 1, "the token is reused");
fail = true;
await assert.rejects(m.newMeetLink(), /insufficient authentication scopes/);
process.env.GOOGLE_MEET_REFRESH_TOKEN = ""; assert.equal(m.meetOn(), false);
console.log("meet checks passed");
