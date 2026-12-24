import Shell from "@/components/app/Shell";
import { requireHr } from "@/lib/auth";
import { workFor } from "@/lib/work";

// HR portal (HR team and admins): employee records, attendance, leave approvals and holidays. No leads, payments or website content.
export default async function HrLayout({ children }: { children: React.ReactNode }) {
  const { profile, isAdmin } = await requireHr();
  const nav: [string, string][] = [["/hr", "Dashboard"], ["/hr/work", "My Work"], ["/hr/attendance", "Attendance"], ["/hr/leave", "Leave"], ["/hr/holidays", "Holidays"], ["/hr/employees", "Employees"]];
  nav.push(isAdmin ? ["/admin", "← Admin dashboard"] : ["/hr/me", "My HR"]);
  return <Shell bell={`${workFor(profile.role)}?tab=alerts`} area="HR" nav={nav} name={profile.full_name || profile.email || "HR"}>{children}</Shell>;
}
