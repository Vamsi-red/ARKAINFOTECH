import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthShell from "@/components/app/AuthShell";
import AuthForm from "@/components/app/AuthForm";
import { signUp } from "@/app/actions/auth";
import { getSession, safeNext } from "@/lib/auth";
import { googleEnabled } from "@/lib/oauth";
import GoogleButton from "@/components/app/GoogleButton";

export const metadata: Metadata = { title: "Create your student account" };

export default async function Register({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if ((await getSession()).profile) redirect(next);
  const google = await googleEnabled();
  return (
    <AuthShell title="Create your account" sub="Register to buy courses, track your enrolments and access learning resources."
      foot={<>Already registered? <a className="font-semibold text-brand-600 underline" href={`/login?next=${encodeURIComponent(next)}`}>Sign in</a></>}>
      {google ? <GoogleButton next={next} label="Sign up with Google" /> : null}
      <AuthForm human action={signUp} submit="Create account" event="sign_up" hidden={{ next }} fields={[
        { name: "full_name", label: "Full name", autoComplete: "name" },
        { name: "phone", label: "Phone / WhatsApp", type: "tel", autoComplete: "tel" },
        { name: "email", label: "Email", type: "email", autoComplete: "email" },
        { name: "password", label: "Password (min 8 characters)", type: "password", autoComplete: "new-password", minLength: 8 }]} />
      <p className="muted mt-4 text-xs">By creating an account you agree to our <a className="underline" href="/privacy">Privacy Policy</a> and <a className="underline" href="/disclaimer">Disclaimer</a>.</p>
    </AuthShell>
  );
}
