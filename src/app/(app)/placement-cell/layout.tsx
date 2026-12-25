import Shell from "@/components/app/Shell";
import { requirePlacement } from "@/lib/auth";
import { workFor } from "@/lib/work";

// Placements portal (Placements team and admins): companies, openings, students' applications and interviews, and placement reports.
export default async function PlacementLayout({ children }: { children: React.ReactNode }) {
  const { profile, isAdmin } = await requirePlacement();
  const nav: [string, string][] = [["/placement-cell", "Dashboard"], ["/placement-cell/work", "My Work"], ["/placement-cell/openings", "Openings"], ["/placement-cell/companies", "Companies"],
    ["/placement-cell/students", "Students"], ["/placement-cell/prep", "Career prep"], ["/placement-cell/reports", "Reports"], ["/placement-cell/placed", "Placed students"]];
  nav.push(isAdmin ? ["/admin", "← Admin dashboard"] : ["/placement-cell/me", "My HR"]);
  return <Shell bell={`${workFor(profile.role)}?tab=alerts`} search="/placement-cell/search" area="Placements" nav={nav} name={profile.full_name || profile.email || "Placements"}>{children}</Shell>;
}
