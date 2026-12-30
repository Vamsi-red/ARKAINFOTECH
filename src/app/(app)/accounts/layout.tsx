import Shell from "@/components/app/Shell";
import { requireFinance } from "@/lib/auth";
import { workFor } from "@/lib/work";
import { menuFor } from "@/lib/menus";

// Accounts portal (Accounts team and admins): money in (payments, dues, cash to confirm), money out (expenses, claims, refunds) and the yearly view.
export default async function AccountsLayout({ children }: { children: React.ReactNode }) {
  const { user, profile, isAdmin } = await requireFinance();
  const nav = menuFor("accounts", { me: !isAdmin, sections: user.app_metadata?.sections });
  return <Shell bell={`${workFor(profile.role)}?tab=alerts`} search="/accounts/search" area="Accounts" nav={nav} name={profile.full_name || profile.email || "Accounts"}>{children}</Shell>;
}
