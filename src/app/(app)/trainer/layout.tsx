import Shell from "@/components/app/Shell";
import { requireBatchArea } from "@/lib/auth";
import { workFor } from "@/lib/work";
import { menuFor } from "@/lib/menus";

// Trainers: only the batches assigned to them. No payments, leads or website content.
export default async function TrainerLayout({ children }: { children: React.ReactNode }) {
  const { user, profile } = await requireBatchArea("/trainer");
  return <Shell bell={`${workFor(profile.role)}?tab=alerts`} search="/trainer/search" area="Trainer" name={profile.full_name || profile.email || "Trainer"} nav={menuFor("trainer", { me: true, sections: user.app_metadata?.sections })}>{children}</Shell>;
}
