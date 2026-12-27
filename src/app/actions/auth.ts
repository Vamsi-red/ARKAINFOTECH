"use server";
import { HUMAN_ERROR, isHuman } from "@/lib/turnstile";
import { redirect } from "next/navigation";
import { z } from "@/lib/zod-friendly";
import { createClient } from "@/lib/supabase/server";
import { homeFor, needsTwoStep, safeNext } from "@/lib/auth";
import { getAttribution } from "@/lib/attribution";

export type FormState = { ok?: string; error?: string } | null;
const SITE = () => process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3243";

export async function signIn(_p: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim(), password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };
  const sb = await createClient();
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: error?.message === "Email not confirmed" ? "Please confirm your email first. Check your inbox." : "Wrong email or password." };
  const { data: profile } = await sb.from("profiles").select("role, extra_roles, is_demo").eq("id", data.user.id).single();
  const next = safeNext(form.get("next"), homeFor(profile?.role));
  redirect(profile && needsTwoStep(profile) ? `/two-step?next=${encodeURIComponent(next)}` : next);
}

const signUpSchema = z.object({
  full_name: z.string().trim().min(2, "Please enter your full name").max(120),
  phone: z.string().trim().regex(/^[+\d][\d\s-]{5,18}$/, "Please enter a valid phone number"),
  email: z.email("Please enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters").max(72),
});

export async function signUp(_p: FormState, form: FormData): Promise<FormState> {
  const parsed = signUpSchema.safeParse(Object.fromEntries(["full_name", "phone", "email", "password"].map((k) => [k, String(form.get(k) ?? "")])));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { email, password, full_name, phone } = parsed.data;
  if (!(await isHuman(form))) return { error: HUMAN_ERROR };
  const next = safeNext(form.get("next"));
  const sb = await createClient();
  const { data, error } = await sb.auth.signUp({
    email, password,
    options: { data: { full_name, phone }, emailRedirectTo: `${SITE()}/auth/confirm?next=${encodeURIComponent(next)}` },
  });
  if (error) return { error: /registered/i.test(error.message) ? "An account with this email already exists. Try signing in." : error.message };
  if (data.session && data.user) await sb.from("profiles").update({ signup_channel: (await getAttribution()).channel }).eq("id", data.user.id);
  if (!data.session) return { ok: "Almost there! We sent a confirmation link to your email. Open it to activate your account." };
  redirect(`${next}${next.includes("?") ? "&" : "?"}welcome=1`);
}

export async function forgotPassword(_p: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim();
  if (!z.email().safeParse(email).success) return { error: "Please enter a valid email." };
  if (!(await isHuman(form))) return { error: HUMAN_ERROR };
  const sb = await createClient();
  await sb.auth.resetPasswordForEmail(email, { redirectTo: `${SITE()}/auth/confirm?next=/reset-password` });
  return { ok: "If an account exists for that email, a reset link is on its way." };
}

export async function resetPassword(_p: FormState, form: FormData): Promise<FormState> {
  const password = String(form.get("password") ?? "");
  if (password.length < 8) return { error: "Password must be at least 8 characters." };
  if (password !== form.get("confirm")) return { error: "Passwords do not match." };
  const sb = await createClient();
  const { error } = await sb.auth.updateUser({ password });
  if (error) return { error: "Your reset link has expired. Request a new one." };
  redirect("/portal?ok=Password+updated");
}

