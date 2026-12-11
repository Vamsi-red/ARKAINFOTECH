import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { homeFor, safeNext } from "@/lib/auth";

// Landing point for email confirmation, password-reset links and Google sign-in.
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  if (url.searchParams.get("error")) return NextResponse.redirect(new URL("/login?error=oauth", url.origin)); // e.g. user cancelled on Google
  const explicitNext = url.searchParams.get("next");
  const sb = await createClient();
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const { error } = code
    ? await sb.auth.exchangeCodeForSession(code)
    : tokenHash && type ? await sb.auth.verifyOtp({ token_hash: tokenHash, type }) : { error: new Error("missing token") };
  if (error) return NextResponse.redirect(new URL(code ? "/login?error=oauth" : "/login?error=link", url.origin));
  // no explicit destination: send admins/managers to their portal, students to theirs
  let next = safeNext(explicitNext);
  if (!explicitNext) {
    const { data: { user } } = await sb.auth.getUser();
    const { data: p } = user ? await sb.from("profiles").select("role").eq("id", user.id).single() : { data: null };
    next = homeFor(p?.role);
  }
  return NextResponse.redirect(new URL(next, url.origin));
}
