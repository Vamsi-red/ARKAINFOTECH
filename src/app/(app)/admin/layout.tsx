import Shell from "@/components/app/Shell";
import { requireAdmin } from "@/lib/auth";
import { workFor } from "@/lib/work";
import { menuFor } from "@/lib/menus";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireAdmin();
  return (
    <Shell bell={`${workFor(profile.role)}?tab=alerts`} search="/admin/search" area="Admin" name={profile.full_name || profile.email || "Admin"} nav={menuFor("admin", { me: false })}>
      {children}
    </Shell>
  );
}
