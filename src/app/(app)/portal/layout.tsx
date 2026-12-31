import Shell from "@/components/app/Shell";
import type { Nav } from "@/components/app/NavLinks";
import { requireStudent } from "@/lib/auth";
import { has } from "@/lib/roles";
import { cookies } from "next/headers";
import { STUDENT_MENU } from "@/lib/menus";
import { referralRule } from "@/lib/referrals";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const [{ profile }, jar, referral] = await Promise.all([requireStudent(), cookies(), referralRule()]);
  const t = jar.get("theme")?.value, theme = t === "dark" || t === "auto" ? t : undefined; // set on Profile → Appearance
  const nav: Nav = [...STUDENT_MENU];
  if (referral.enabled) nav.push(["/portal/refer", "Refer a friend"]); // only while the programme runs
  if (has(profile, "manager")) nav.push(["/manager", "Manager portal"]);
  nav.push(["/auth/signout", "Sign out"]);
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
