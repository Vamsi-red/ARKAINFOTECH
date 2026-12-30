import Shell from "@/components/app/Shell";
import { requireLeads } from "@/lib/auth";
import { LEVELS, levelOf } from "@/lib/sales-team";
import { workFor } from "@/lib/work";
import { menuFor } from "@/lib/menus";

// Sales (counsellor accounts): their own leads plus unassigned ones; leaders (Team Leader and up) also see everyone below them.
// No prices to edit, no website content, no other people's payments.
export default async function SalesLayout({ children }: { children: React.ReactNode }) {
  const { user, profile, isLead } = await requireLeads("/sales");
  return (
    <Shell bell={`${workFor(profile.role)}?tab=alerts`} search="/sales/search" area={isLead ? `Sales · ${LEVELS[levelOf(profile.sales_level)]}` : "Sales"} name={profile.full_name || profile.email || "Sales"} nav={menuFor("counsellor", { me: true, lead: isLead, sections: user.app_metadata?.sections })}>
      {children}
    </Shell>
  );
}
