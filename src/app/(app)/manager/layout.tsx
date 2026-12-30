import Shell from "@/components/app/Shell";
import { requireEditor } from "@/lib/auth";
import { workFor } from "@/lib/work";
import { menuFor } from "@/lib/menus";

// Content portal for Arka's content team: courses, blog, trainers, testimonials, website text.
// No enquiries, students, payments or coupons here; those stay in /admin. Job postings are HR's.
export default async function ManagerLayout({ children }: { children: React.ReactNode }) {
  const { user, profile } = await requireEditor("/manager");
  const nav = menuFor("manager", { me: profile.role !== "admin", sections: user.app_metadata?.sections });
  return (
    <Shell bell={`${workFor(profile.role)}?tab=alerts`} search="/manager/search" area="Content manager" nav={nav} name={profile.full_name || profile.email || "Manager"}>
      {children}
    </Shell>
  );
}
