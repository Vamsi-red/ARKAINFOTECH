import Shell from "@/components/app/Shell";
import { requireBatchArea } from "@/lib/auth";
import { workFor } from "@/lib/work";

// Trainers: only the batches assigned to them. No payments, leads or website content.
export default async function TrainerLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireBatchArea("/trainer");
  return <Shell bell={`${workFor(profile.role)}?tab=alerts`} search="/trainer/search" area="Trainer" name={profile.full_name || profile.email || "Trainer"} nav={[["/trainer", "My batches"], ["/trainer/work", "My Work"], ["/trainer/reports", "Reports"], ["/trainer/me", "My HR"]]}>{children}</Shell>;
}
