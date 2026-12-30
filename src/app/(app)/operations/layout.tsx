import Shell from "@/components/app/Shell";
import { requireOps } from "@/lib/auth";
import { workFor } from "@/lib/work";
import { menuFor } from "@/lib/menus";

// Operations portal (Operations team and admins): the team's day, departments, purchase requests, the issue desk and documents.
export default async function OperationsLayout({ children }: { children: React.ReactNode }) {
  const { user, profile, isAdmin } = await requireOps();
  const nav = menuFor("operations", { me: !isAdmin, sections: user.app_metadata?.sections });
  return <Shell bell={`${workFor(profile.role)}?tab=alerts`} search="/operations/search" area="Operations" nav={nav} name={profile.full_name || profile.email || "Operations"}>{children}</Shell>;
}
