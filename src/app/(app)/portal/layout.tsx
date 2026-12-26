import Shell from "@/components/app/Shell";
import { requireStudent } from "@/lib/auth";
import { has } from "@/lib/roles";
import { cookies } from "next/headers";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const [{ profile }, jar] = await Promise.all([requireStudent(), cookies()]);
  const t = jar.get("theme")?.value, theme = t === "dark" || t === "auto" ? t : undefined; // set on Profile → Appearance
  const nav: [string, string][] = [["/portal", "Dashboard"], ["/portal/courses", "My courses"], ["/portal/progress", "My progress"], ["/portal/plan", "My plan"], ["/portal/classes", "Live classes"], ["/portal/browse", "Browse courses"], ["/portal/career", "Career"], ["/portal/payments", "Payments"], ["/portal/support", "Help & support"], ["/portal/profile", "Profile"]];
  if (profile.role === "admin") nav.push(["/admin", "Admin dashboard"]);
  if (has(profile, "manager")) nav.push(["/manager", "Manager portal"]);
  return (
    <Shell area="Student portal" nav={nav} name={profile.full_name || profile.email || ""} bell="/portal/notifications" theme={theme}>
      {!profile.phone ? (
        <p className="mb-6 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Add your phone / WhatsApp number so our team can share batch details and class links. <a className="font-semibold underline" href="/portal/profile">Add it now</a>
        </p>
      ) : null}
      {children}
    </Shell>
  );
}
