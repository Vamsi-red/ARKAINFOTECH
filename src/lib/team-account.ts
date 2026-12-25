import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail, siteUrl } from "@/lib/email";
import { ROLE_LABEL } from "@/lib/org";

// Team roles anyone but an admin may give (making an admin stays a database-only step).
export const GIVABLE_ROLES = ["manager", "counsellor", "trainer", "hr", "accounts", "placement", "operations"] as const;
export type GivableRole = (typeof GIVABLE_ROLES)[number];

// A team account for this email: a student account (or one made long ago and removed from the team) becomes a team account;
// with no account at all, one is made (no password: they sign in with Google or "Forgot password") and told by email.
// The database stamps the employee code, joining date and department when the role changes from student.
export async function teamAccountFor(email: string, name: string, role: GivableRole, extra: { department_id?: string | null; designation?: string | null; joined_on?: string | null; reports_to?: string | null } = {}) {
  const db = createAdminClient();
  const { data: found } = await db.from("profiles").select("id, role, full_name").ilike("email", email.replace(/[\\%_]/g, "\\$&")).maybeSingle();
  if (found && found.role !== "student") return { error: `${email} is already on the team (${ROLE_LABEL[found.role] ?? found.role}).` };
  let id = found?.id;
  if (!id) {
    const { data, error } = await db.auth.admin.createUser({ email, email_confirm: true, user_metadata: { full_name: name, created_via: "team" } });
    if (error || !data.user) return { error: error?.message ?? "Could not make the account." };
    id = data.user.id;
  }
  const details = Object.fromEntries(Object.entries(extra).filter(([, v]) => v)); // empty fields keep what the database fills in
  const { error } = await db.from("profiles").update({ role, ...(found?.full_name || !name ? {} : { full_name: name }), ...details }).eq("id", id);
  if (error) return { error: error.message };
  await sendEmail(email, "Your Arka Infotech team account", [
    `Hi ${name || found?.full_name || "there"},`,
    `Your Arka Infotech account is ready: you're on the team as ${ROLE_LABEL[role]}.`,
    `Sign in with Google using ${email}, or choose “Forgot password” on the sign-in page to set a password.`,
    "My Work has your tasks and daily report, and My HR your attendance, leave and payslips.",
  ], { label: "Sign in", url: `${siteUrl()}/login` });
  return { id, created: !found };
}
