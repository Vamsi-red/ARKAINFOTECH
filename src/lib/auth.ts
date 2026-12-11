import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

export const getSession = cache(async () => {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { user: null, profile: null };
  const { data: profile } = await sb.from("profiles").select("*").eq("id", user.id).single();
  return { user, profile };
});

export async function requireStudent(next = "/portal") {
  const s = await getSession();
  if (!s.user || !s.profile) redirect(`/login?next=${encodeURIComponent(next)}`);
  return { user: s.user, profile: s.profile };
}

// Where each role lands after login.
export const homeFor = (role?: string | null) => (role === "admin" ? "/admin" : role === "manager" ? "/manager" : "/portal");

export async function requireAdmin() {
  const s = await getSession();
  if (!s.user || !s.profile) redirect("/login?next=/admin");
  if (s.profile.role !== "admin") redirect(homeFor(s.profile.role));
  return { user: s.user, profile: s.profile };
}

// Content area (courses, blog, trainers, testimonials, website text): admins and managers.
export async function requireEditor(next = "/manager") {
  const s = await getSession();
  if (!s.user || !s.profile) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (s.profile.role !== "admin" && s.profile.role !== "manager") redirect("/portal");
  return { user: s.user, profile: s.profile };
}

export const requireEditorWrite = () => requireEditor();

export const requireAdminWrite = () => requireAdmin();

// Only allow same-site relative redirects after login (blocks open redirects like //evil.com).
export const safeNext = (n: unknown, fallback = "/portal") =>
  typeof n === "string" && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : fallback;
