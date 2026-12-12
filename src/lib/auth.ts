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
export const homeFor = (role?: string | null) => (role === "admin" ? "/admin" : role === "manager" ? "/manager" : role === "counsellor" ? "/counsellor" : "/portal");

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

// Leads: admins (everything) and counsellors (their own + unassigned leads, enforced by RLS).
export type LeadsBase = "/admin" | "/counsellor";
export async function requireLeads(base: LeadsBase) {
  const s = await getSession();
  if (!s.user || !s.profile) redirect(`/login?next=${base}`);
  const want = base === "/admin" ? "admin" : "counsellor";
  if (s.profile.role !== want) redirect(homeFor(s.profile.role));
  return { user: s.user, profile: s.profile, isAdmin: want === "admin" };
}
export async function requireLeadsWrite() {
  const s = await getSession();
  if (!s.user || !s.profile || (s.profile.role !== "admin" && s.profile.role !== "counsellor")) redirect("/login");
  return { user: s.user, profile: s.profile, isAdmin: s.profile.role === "admin", base: (s.profile.role === "admin" ? "/admin" : "/counsellor") as LeadsBase };
}

// Only allow same-site relative redirects after login (blocks open redirects like //evil.com).
export const safeNext = (n: unknown, fallback = "/portal") =>
  typeof n === "string" && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : fallback;
