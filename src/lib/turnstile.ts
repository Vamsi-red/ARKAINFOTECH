import "server-only";
import { headers } from "next/headers";

// Cloudflare Turnstile (free bot check). Server side of the widget in components/Turnstile.tsx.
// Off until TURNSTILE_SECRET_KEY is set, so forms keep working without it.
export async function isHuman(form: FormData) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  const token = String(form.get("cf-turnstile-response") ?? "");
  if (!token || token.length > 2048) return false;
  const h = await headers();
  const ip = h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) }),
    });
    const out = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
    if (!out.success) console.warn("turnstile rejected", out["error-codes"]);
    return !!out.success;
  } catch (e) {
    console.error("turnstile unreachable", e); // don't lose real leads if Cloudflare is down
    return true;
  }
}

export const HUMAN_ERROR = "Please complete the quick security check and try again.";
