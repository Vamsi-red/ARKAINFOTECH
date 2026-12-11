// Run: npm run check:attribution
import { channelFor } from "../src/lib/channel.ts";
const cases: [Record<string, string> | null, string][] = [
  [null, "direct"], [{ s: "IG" }, "instagram"], [{ s: "fb", m: "paid" }, "facebook"], [{ r: "www.google.co.in" }, "google"],
  [{ r: "l.instagram.com" }, "instagram"], [{ r: "lnkd.in" }, "linkedin"], [{ r: "some-blog.com" }, "referral"], [{ c: "RAHUL500" }, "referral-code"],
  [{ s: "Partner Site!" }, "partnersite"], [{ s: "!!!" }, "other"],
];
for (const [inp, want] of cases) { const got = channelFor(inp); if (got !== want) { console.error("FAIL", inp, got, "≠", want); process.exit(1); } }
console.log("attribution check ok");
