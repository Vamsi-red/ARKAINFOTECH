import Shell from "@/components/app/Shell";
import { requireHr } from "@/lib/auth";
import { workFor } from "@/lib/work";
import { menuFor } from "@/lib/menus";

// HR portal (HR team and admins): employee records, attendance, leave, requests, holidays, payroll, hiring, job postings, reviews and exits. No leads, payments or website content.
export default async function HrLayout({ children }: { children: React.ReactNode }) {
  const { user, profile, isAdmin } = await requireHr();
  const nav = menuFor("hr", { me: !isAdmin, sections: user.app_metadata?.sections });
  return <Shell bell={`${workFor(profile.role)}?tab=alerts`} search="/hr/search" area="HR" nav={nav} name={profile.full_name || profile.email || "HR"}>{children}</Shell>;
}
