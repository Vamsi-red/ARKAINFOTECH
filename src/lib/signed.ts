import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Tamper-proof links for one purpose (review form, unsubscribe): `${id}.${sig}`. Key derived from the service key.
const sig = (purpose: string, id: string) => createHmac("sha256", `${purpose}:${process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""}`).update(id).digest("base64url").slice(0, 32);
export const signId = (purpose: string, id: string) => `${id}.${sig(purpose, id)}`;
export function readSigned(purpose: string, token: string) {
  const i = token.lastIndexOf(".");
  if (i < 1) return null;
  const id = token.slice(0, i), got = Buffer.from(token.slice(i + 1)), want = Buffer.from(sig(purpose, id));
  return got.length === want.length && timingSafeEqual(got, want) ? id : null;
}
