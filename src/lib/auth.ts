import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { has } from "./roles";

const loadSession = cache(async () => {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { user: null, profile: null, pending: false };
  const { data: profile } = await sb.from("profiles").select("*").eq("id", user.id).single();
  return { user, profile, pending: !!profile && needsTwoStep(profile) && !(await twoStepDone(sb)) };
});
// Pages, actions and routes: someone who still owes their two-step code goes to /two-step first.
// `here`: where to come back to after the code (only pages reached from an email link pass it).
export async function getSession(here?: string) {
  const s = await loadSession();
  if (s.pending) redirect(`/two-step${here ? `?next=${encodeURIComponent(here)}` : ""}`);
  return { user: s.user, profile: s.profile };
}
// Shared and public bits (the site header, the menus, analytics): someone who owes their code counts as signed out,
// so these never redirect (they also render around /two-step itself).
export async function peekSession() {
  const s = await loadSession();
  return s.pending ? { user: null, profile: null } : { user: s.user, profile: s.profile };
}

// Admins, HR and Accounts use two-step sign-in: after their password, a 6-digit code from an authenticator app (Supabase's TOTP).
// Until they've entered it in this session, every signed-in page and action sends them to /two-step, and the database's role
// checks refuse them too (two_step_ok()). Demo accounts are left out: the database gives them nothing anyway.
export const needsTwoStep = (p: { role: string; extra_roles?: string[] | null; is_demo?: boolean | null }) => !p.is_demo && (p.role === "admin" || has(p, "hr") || has(p, "accounts"));
// The session's level, from its token (getUser has just checked that token with Supabase): aal2 once the code was entered.
export async function twoStepDone(sb: Awaited<ReturnType<typeof createClient>>) {
  const { data: { session } } = await sb.auth.getSession();
  try { return JSON.parse(Buffer.from(session!.access_token.split(".")[1], "base64url").toString()).aal === "aal2"; } catch { return false; }
}

export async function requireStudent(next = "/portal") {
  const s = await getSession();
  if (!s.user || !s.profile) redirect(`/login?next=${encodeURIComponent(next)}`);
  return { user: s.user, profile: s.profile };
}

// Where each role lands after login.
export const homeFor = (role?: string | null) => (role === "admin" ? "/admin" : role === "manager" ? "/manager" : role === "counsellor" ? "/sales" : role === "trainer" ? "/trainer" : role === "hr" ? "/hr" : role === "accounts" ? "/accounts" : role === "placement" ? "/placement-cell" : role === "operations" ? "/operations" : "/portal");
// Each team member's own HR page (check-in, leave). Admins have none: they work from /hr.
export const meFor = (role?: string | null) => (role === "admin" ? "/hr" : `${homeFor(role)}/me`);

// HR portal: admins and HR.
export async function requireHr() {
  const s = await getSession();
  if (!s.user || !s.profile) redirect("/login?next=/hr");
  if (s.profile.role !== "admin" && !has(s.profile, "hr")) redirect(homeFor(s.profile.role));
  return { user: s.user, profile: s.profile, isAdmin: s.profile.role === "admin" };
}
// Accounts portal: admins and the Accounts team.
export async function requireFinance() {
  const s = await getSession();
  if (!s.user || !s.profile) redirect("/login?next=/accounts");
  if (s.profile.role !== "admin" && !has(s.profile, "accounts")) redirect(homeFor(s.profile.role));
  return { user: s.user, profile: s.profile, isAdmin: s.profile.role === "admin" };
}
// Placements portal: admins and the Placements team.
export async function requirePlacement() {
  const s = await getSession();
  if (!s.user || !s.profile) redirect("/login?next=/placement-cell");
  if (s.profile.role !== "admin" && !has(s.profile, "placement")) redirect(homeFor(s.profile.role));
  return { user: s.user, profile: s.profile, isAdmin: s.profile.role === "admin" };
}
// Operations portal: admins and the Operations team.
export async function requireOps() {
  const s = await getSession();
  if (!s.user || !s.profile) redirect("/login?next=/operations");
  if (s.profile.role !== "admin" && !has(s.profile, "operations")) redirect(homeFor(s.profile.role));
  return { user: s.user, profile: s.profile, isAdmin: s.profile.role === "admin" };
}
// Anyone on the team (not students): check in, apply for leave, approve their reports' leave.
export async function requireStaff() {
  const s = await getSession();
  if (!s.user || !s.profile) redirect("/login");
  if (s.profile.role === "student") redirect("/portal");
  return { user: s.user, profile: s.profile };
}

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
  if (s.profile.role !== "admin" && !has(s.profile, "manager")) redirect(homeFor(s.profile.role));
  return { user: s.user, profile: s.profile };
}

export const requireEditorWrite = () => requireEditor();

export const requireAdminWrite = () => requireAdmin();

// Leads: admins (everything) and counsellors (their own + unassigned leads, enforced by RLS).
export type LeadsBase = "/admin" | "/sales";
export async function requireLeads(base: LeadsBase) {
  const s = await getSession();
  if (!s.user || !s.profile) redirect(`/login?next=${base}`);
  const want = base === "/admin" ? "admin" : "counsellor";
  if (s.profile.role !== want) redirect(homeFor(s.profile.role));
  return { user: s.user, profile: s.profile, isAdmin: want === "admin", isLead: want === "admin" || s.profile.sales_level !== "bda" };
}
export async function requireLeadsWrite() {
  const s = await getSession();
  if (!s.user || !s.profile || (s.profile.role !== "admin" && s.profile.role !== "counsellor")) redirect("/login");
  return { user: s.user, profile: s.profile, isAdmin: s.profile.role === "admin", isLead: s.profile.role === "admin" || s.profile.sales_level !== "bda", base: (s.profile.role === "admin" ? "/admin" : "/sales") as LeadsBase };
}

// Only allow same-site relative redirects after login (blocks open redirects like //evil.com).
// Salespeople whose leads and numbers the signed-in user may see: themselves and everyone below them
// in the sales hierarchy (the same rule RLS applies to leads). null = admin, who sees everyone.
export async function myTree(isAdmin: boolean): Promise<string[] | null> {
  if (isAdmin) return null;
  const { data } = await (await createClient()).rpc("my_sales_tree");
  return data ?? [];
}

export const safeNext = (n: unknown, fallback = "/portal") =>
  typeof n === "string" && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : fallback;

// Batches: admins (any batch) and trainers (only batches assigned to them).
export type BatchBase = "/admin" | "/trainer";
export async function requireBatchArea(base: BatchBase) {
  const s = await getSession();
  if (!s.user || !s.profile) redirect(`/login?next=${base}`);
  const want = base === "/admin" ? "admin" : "trainer";
  if (want === "admin" ? s.profile.role !== "admin" : !has(s.profile, "trainer")) redirect(homeFor(s.profile.role));
  return { user: s.user, profile: s.profile, isAdmin: want === "admin", isLead: want === "admin" || !!s.profile.is_team_lead };
}
// For actions: may this user change this batch? (admin, or its trainer)
export async function requireBatchWrite(batchId: string) {
  const s = await getSession();
  if (!s.user || !s.profile || !/^[0-9a-f-]{36}$/.test(batchId)) redirect("/login");
  const isAdmin = s.profile.role === "admin";
  if (!isAdmin) {
    const sb = await createClient();
    const { data } = await sb.from("batches").select("trainer_id").eq("id", batchId).maybeSingle();
    if (!has(s.profile, "trainer") || data?.trainer_id !== s.user.id) redirect(homeFor(s.profile.role));
  }
  return { profile: s.profile, isAdmin, base: (isAdmin ? "/admin" : "/trainer") as BatchBase };
}