import Shell from "@/components/app/Shell";
import { requireFinance } from "@/lib/auth";
import { workFor } from "@/lib/work";

// Accounts portal (Accounts team and admins): money in (payments, dues, cash to confirm), money out (expenses, claims, refunds) and the yearly view.
export default async function AccountsLayout({ children }: { children: React.ReactNode }) {
  const { profile, isAdmin } = await requireFinance();
  const nav: [string, string][] = [["/accounts", "Dashboard"], ["/accounts/work", "My Work"], ["/accounts/payments", "Payments"], ["/accounts/dues", "Dues"], ["/accounts/reconcile", "Reconcile"], ["/accounts/invoices", "Invoices"], ["/accounts/expenses", "Expenses"], ["/accounts/purchases", "Purchases"], ["/accounts/vendors", "Vendors"], ["/accounts/trainers", "Trainer pay"], ["/accounts/incentives", "Incentives"], ["/accounts/tax", "Tax records"], ["/accounts/refunds", "Refunds"]];
  nav.push(isAdmin ? ["/admin", "← Admin dashboard"] : ["/accounts/me", "My HR"]);
  return <Shell bell={`${workFor(profile.role)}?tab=alerts`} search="/accounts/search" area="Accounts" nav={nav} name={profile.full_name || profile.email || "Accounts"}>{children}</Shell>;
}
