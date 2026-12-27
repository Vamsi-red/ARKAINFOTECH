import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthShell from "@/components/app/AuthShell";
import AuthForm from "@/components/app/AuthForm";
import { resetPassword } from "@/app/actions/auth";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function Reset() {
  if (!(await getSession("/reset-password")).user) redirect("/forgot-password");
  return (
    <AuthShell title="Choose a new password">
      <AuthForm action={resetPassword} submit="Update password" fields={[
        { name: "password", label: "New password", type: "password", autoComplete: "new-password", minLength: 8 },
        { name: "confirm", label: "Confirm password", type: "password", autoComplete: "new-password", minLength: 8 }]} />
    </AuthShell>
  );
}
