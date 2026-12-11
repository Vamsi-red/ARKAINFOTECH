import Shell from "@/components/app/Shell";
import { requireStudent } from "@/lib/auth";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireStudent();
  const nav: [string, string][] = [["/portal", "Dashboard"], ["/portal/courses", "My courses"], ["/portal/browse", "Browse courses"], ["/portal/payments", "Payments"], ["/portal/profile", "Profile"]];
  if (profile.role === "admin") nav.push(["/admin", "Admin dashboard"]);
  if (profile.role === "manager") nav.push(["/manager", "Manager portal"]);
  return <Shell area="Student portal" nav={nav} name={profile.full_name || profile.email || ""}>{children}</Shell>;
}
