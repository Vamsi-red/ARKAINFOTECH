import Shell from "@/components/app/Shell";
import { requireLeads } from "@/lib/auth";

// Sales (counsellor accounts): their own leads plus unassigned ones; team leads see the whole team.
// No prices to edit, no website content, no other people's payments.
export default async function SalesLayout({ children }: { children: React.ReactNode }) {
  const { profile, isLead } = await requireLeads("/sales");
  return (
    <Shell area={isLead ? "Sales · Team lead" : "Sales"} name={profile.full_name || profile.email || "Sales"} nav={[
      ["/sales", "Dashboard"], ["/sales/next", "Next lead"], ["/sales/enquiries", "Leads"], ["/sales/add", "Add lead"], ["/sales/collections", "Collections"], ["/sales/incentives", "My incentives"],
      ...(isLead ? [["/sales/team", "Team"] as [string, string]] : [])]}>
      {children}
    </Shell>
  );
}
