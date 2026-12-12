import Shell from "@/components/app/Shell";
import { requireLeads } from "@/lib/auth";

// Counsellors: their own leads (plus unassigned ones to pick up). No payments, prices or website content.
export default async function CounsellorLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireLeads("/counsellor");
  return (
    <Shell area="Counsellor" name={profile.full_name || profile.email || "Counsellor"} nav={[["/counsellor", "My dashboard"], ["/counsellor/enquiries", "Leads"]]}>
      {children}
    </Shell>
  );
}
