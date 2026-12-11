import type { Metadata } from "next";
import AuthShell from "@/components/app/AuthShell";
import AuthForm from "@/components/app/AuthForm";
import { forgotPassword } from "@/app/actions/auth";

export const metadata: Metadata = { title: "Reset password" };

export default function Forgot() {
  return (
    <AuthShell title="Reset your password" sub="Enter your account email and we will send you a reset link." foot={<a className="underline" href="/login">Back to sign in</a>}>
      <AuthForm human action={forgotPassword} submit="Send reset link" fields={[{ name: "email", label: "Email", type: "email", autoComplete: "email" }]} />
    </AuthShell>
  );
}
