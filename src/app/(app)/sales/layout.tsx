import Shell from "@/components/app/Shell";
import { requireLeads } from "@/lib/auth";
import { LEVELS, levelOf } from "@/lib/sales-team";
import { workFor } from "@/lib/work";

// Sales (counsellor accounts): their own leads plus unassigned ones; leaders (Team Leader and up) also see everyone below them.
// No prices to edit, no website content, no other people's payments.
export default async function SalesLayout({ children }: { children: React.ReactNode }) {
  const { profile, isLead } = await requireLeads("/sales");
  return (
    <Shell bell={`${workFor(profile.role)}?tab=alerts`} search="/sales/search" area={isLead ? `Sales · ${LEVELS[levelOf(profile.sales_level)]}` : "Sales"} name={profile.full_name || profile.email || "Sales"} nav={[
      ["/sales", "Dashboard"], ["/sales/work", "My Work"], ["/sales/next", "Next lead"], ["/sales/enquiries", "Leads"], ["/sales/add", "Add lead"], ["/sales/collections", "Collections"], ["/sales/incentives", "My performance"], ["/sales/me", "My HR"],
      ...(isLead ? [["/sales/team", "Team"], ["/sales/org", "Org chart"]] as [string, string][] : [])]}>
      {children}
    </Shell>
  );
}
