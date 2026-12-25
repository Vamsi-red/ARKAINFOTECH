import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthShell from "@/components/app/AuthShell";
import AuthForm from "@/components/app/AuthForm";
import { signIn } from "@/app/actions/auth";
import { getSession, homeFor, safeNext } from "@/lib/auth";
import { googleEnabled } from "@/lib/oauth";
import GoogleButton from "@/components/app/GoogleButton";

export const metadata: Metadata = { title: "Sign in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; again?: string }> }) {
  const sp = await searchParams;
  const { profile } = await getSession();
  // ?again=1: signed in already, but salaries and ID documents ask for a fresh sign-in (see lib/sensitive.ts)
  const again = !!profile && sp.again === "1";
  if (profile && !again) redirect(safeNext(sp.next, homeFor(profile.role)));
  const next = safeNext(sp.next, "");
  const google = await googleEnabled();
  return (
    <AuthShell title={again ? "Confirm it's you" : "Sign in"} sub={again ? "Sign in again to open salaries, ID documents and bank details. You'll go straight back." : "Students, managers and the Arka admin team sign in here."}
      foot={again ? <a className="underline" href="/forgot-password">Forgot password?</a> : <>New student? <a className="font-semibold text-brand-600 underline" href={`/register${next ? `?next=${encodeURIComponent(next)}` : ""}`}>Create an account</a> · <a className="underline" href="/forgot-password">Forgot password?</a></>}>
      {sp.error === "oauth" ? <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">Google sign-in didn&apos;t complete. Please try again, or use your email and password.</p> : null}
      {google ? <GoogleButton next={next || undefined} /> : null}
      {sp.error === "link" ? <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">That link has expired or was already used. Sign in or request a new one.</p> : null}
      <AuthForm action={signIn} submit="Sign in" event="login" hidden={next ? { next } : undefined} fields={[
        { name: "email", label: "Email", type: "email", autoComplete: "email", defaultValue: again ? profile.email ?? undefined : undefined },
        { name: "password", label: "Password", type: "password", autoComplete: "current-password" }]} />
    </AuthShell>
  );
}

