import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Signed, expiring brochure links (/brochure/<courseId>?t=<expiry>.<sig>), handed out only after the details form.
const key = () => `brochure:${process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""}`;
const sign = (id: string, exp: number) => createHmac("sha256", key()).update(`${id}.${exp}`).digest("base64url");

export function brochureLink(courseId: string, hours: number) {
  const exp = Math.floor(Date.now() / 1000) + hours * 3600;
  return `/brochure/${courseId}?t=${exp}.${sign(courseId, exp)}`;
}

export function validBrochureToken(courseId: string, token: string) {
  const [e, sig] = token.split(".");
  const exp = Number(e);
  if (!exp || !sig || exp < Date.now() / 1000) return false;
  const want = Buffer.from(sign(courseId, exp)), got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}
