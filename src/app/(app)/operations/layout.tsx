import Shell from "@/components/app/Shell";
import { requireOps } from "@/lib/auth";
import { workFor } from "@/lib/work";

// Operations portal (Operations team and admins): the team's day, departments, purchase requests, the issue desk and documents.
export default async function OperationsLayout({ children }: { children: React.ReactNode }) {
  const { profile, isAdmin } = await requireOps();
  const nav: [string, string][] = [["/operations", "Dashboard"], ["/operations/work", "My Work"], ["/operations/departments", "Departments"], ["/operations/purchases", "Purchases"],
    ["/operations/issues", "Issues"], ["/operations/renewals", "Renewals"], ["/operations/reports", "Reports"], ["/operations/work?tab=documents", "Documents"]];
  nav.push(isAdmin ? ["/admin", "← Admin dashboard"] : ["/operations/me", "My HR"]);
  return <Shell bell={`${workFor(profile.role)}?tab=alerts`} search="/operations/search" area="Operations" nav={nav} name={profile.full_name || profile.email || "Operations"}>{children}</Shell>;
}
