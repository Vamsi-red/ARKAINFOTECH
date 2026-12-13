"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "@/lib/zod-friendly";
import { createClient } from "@/lib/supabase/server";
import { requireStudent } from "@/lib/auth";
import type { FormState } from "./auth";

const schema = z.object({
  full_name: z.string().trim().min(2, "Please enter your full name").max(120),
  phone: z.string().trim().regex(/^[+\d][\d\s-]{5,18}$/, "Please enter a valid phone number"),
});

export async function updateProfile(_p: FormState, form: FormData): Promise<FormState> {
  const { profile } = await requireStudent();
  const parsed = schema.safeParse({ full_name: form.get("full_name"), phone: form.get("phone") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const sb = await createClient();
  const { error } = await sb.from("profiles").update(parsed.data).eq("id", profile.id);
  if (error) return { error: "Could not save. Please try again." };
  revalidatePath("/portal", "layout");
  const next = String(form.get("next") ?? "");
  if (/^\/checkout\/[a-z0-9-]+(\?[\w=&%-]*)?$/.test(next)) redirect(next);
  return { ok: "Saved." };
}

export async function changePassword(_p: FormState, form: FormData): Promise<FormState> {
  await requireStudent();
  const password = String(form.get("password") ?? "");
  if (password.length < 8) return { error: "Password must be at least 8 characters." };
  if (password !== form.get("confirm")) return { error: "Passwords do not match." };
  const sb = await createClient();
  const { error } = await sb.auth.updateUser({ password });
  return error ? { error: error.message } : { ok: "Password updated." };
}

// Checkout asks for a phone right on the page (Google sign-ups have none), then reloads checkout.
export async function addPhoneAndContinue(form: FormData) {
  const { profile } = await requireStudent();
  const back = String(form.get("back") ?? "");
  const to = /^\/checkout\/[a-z0-9-]+(\?[\w=&%-]*)?$/.test(back) ? back : "/portal";
  const phone = schema.shape.phone.safeParse(form.get("phone"));
  if (!phone.success) redirect(`${to}${to.includes("?") ? "&" : "?"}phone_error=1`);
  const sb = await createClient();
  await sb.from("profiles").update({ phone: phone.data }).eq("id", profile.id);
  revalidatePath("/portal", "layout");
  redirect(to);
}
