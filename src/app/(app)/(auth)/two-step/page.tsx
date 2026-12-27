import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthShell from "@/components/app/AuthShell";
import { createClient } from "@/lib/supabase/server";
import { homeFor, needsTwoStep, safeNext, twoStepDone } from "@/lib/auth";
import TwoStep from "./TwoStep";

export const metadata: Metadata = { title: "Two-step sign-in", robots: { index: false } };

// After the password: admins, HR and Accounts enter a code from their authenticator app, or set one up the first time.
// Reads the session itself: getSession would send them straight back here.
export default async function TwoStepPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data: p } = await sb.from("profiles").select("role, extra_roles, is_demo").eq("id", user.id).single();
  const next = safeNext((await searchParams).next, homeFor(p?.role));
  if (!p || !needsTwoStep(p) || (await twoStepDone(sb))) redirect(next);
  const factor = user.factors?.find((f) => f.factor_type === "totp" && f.status === "verified");
  return (
    <AuthShell title={factor ? "Enter your code" : "Set up two-step sign-in"}
      sub={factor ? "Open your authenticator app and type the 6-digit code it shows for Arka Infotech." : "Your account can see salaries, ID documents or money, so it needs a code from your phone as well as your password. It takes a minute, once."}
      foot={<>Lost your phone? Ask another admin to reset your two-step sign-in from your page under Admin → Team. <form action="/auth/signout" method="post" className="mt-3"><button className="underline">Sign out</button></form></>}>
      <TwoStep factorId={factor?.id ?? null} next={next} />
    </AuthShell>
  );
}
