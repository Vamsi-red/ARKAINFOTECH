// Lead channel from first-touch data (UTM source, referring host, referral code). Pure: no server imports.
const SOURCE_ALIASES: Record<string, string> = {
  ig: "instagram", instagram: "instagram", insta: "instagram", fb: "facebook", facebook: "facebook", meta: "facebook",
  google: "google", gads: "google", adwords: "google", yt: "youtube", youtube: "youtube", linkedin: "linkedin", li: "linkedin",
  whatsapp: "whatsapp", wa: "whatsapp", email: "email", newsletter: "email",
};
const HOST_CHANNELS: [RegExp, string][] = [
  [/(^|\.)google\./, "google"], [/(^|\.)(instagram\.com|l\.instagram\.com)$/, "instagram"], [/(^|\.)(facebook\.com|fb\.com|m\.facebook\.com|l\.facebook\.com)$/, "facebook"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "linkedin"], [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"], [/(^|\.)(wa\.me|whatsapp\.com)$/, "whatsapp"],
  [/(^|\.)(bing\.com|duckduckgo\.com|yahoo\.com)$/, "search"], [/(^|\.)(t\.co|twitter\.com|x\.com)$/, "twitter"],
];

// Turn the first-touch cookie into a clean channel + raw details for the enquiry/profile row.
export function channelFor(a: { s?: string; m?: string; c?: string; r?: string } | null): string {
  if (!a) return "direct";
  const s = (a.s ?? "").toLowerCase().trim();
  if (s) return SOURCE_ALIASES[s] ?? (s.replace(/[^a-z0-9_-]/g, "").slice(0, 30) || "other");
  if (a.r) for (const [re, ch] of HOST_CHANNELS) if (re.test(a.r)) return ch;
  if (a.r) return "referral";
  if (a.c) return "referral-code";
  return "direct";
}

