import Shell from "@/components/app/Shell";
import { requirePlacement } from "@/lib/auth";
import { workFor } from "@/lib/work";
import { menuFor } from "@/lib/menus";

// Placements portal (Placements team and admins): companies, openings, students' applications and interviews, and placement reports.
export default async function PlacementLayout({ children }: { children: React.ReactNode }) {
  const { user, profile, isAdmin } = await requirePlacement();
  const nav = menuFor("placement", { me: !isAdmin, sections: user.app_metadata?.sections });
  return <Shell bell={`${workFor(profile.role)}?tab=alerts`} search="/placement-cell/search" area="Placements" nav={nav} name={profile.full_name || profile.email || "Placements"}>{children}</Shell>;
}
