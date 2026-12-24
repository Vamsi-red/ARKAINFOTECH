import Shell from "@/components/app/Shell";
import { requireEditor } from "@/lib/auth";
import { workFor } from "@/lib/work";

// Content portal for Arka's content team: courses, blog, trainers, testimonials, website text.
// No enquiries, students, payments or coupons here; those stay in /admin.
export default async function ManagerLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireEditor("/manager");
  const nav: [string, string][] = [["/manager", "Dashboard"], ["/manager/work", "My Work"], ["/manager/courses", "Courses & tracks"], ["/manager/batches", "Batches"], ["/manager/calendar", "Calendar"], ["/manager/blog", "Blog"], ["/manager/media", "Media"], ["/manager/brochures", "Brochures"], ["/manager/trainers", "Trainers"],
    ["/manager/testimonials", "Testimonials"], ["/manager/jobs", "Job postings"], ["/manager/content", "Website content"]];
  if (profile.role === "manager") nav.push(["/manager/me", "My HR"]);
  if (profile.role === "admin") nav.push(["/admin", "← Admin dashboard"]);
  return (
    <Shell bell={`${workFor(profile.role)}?tab=alerts`} search="/manager/search" area="Content manager" nav={nav} name={profile.full_name || profile.email || "Manager"}>
      {children}
    </Shell>
  );
}
