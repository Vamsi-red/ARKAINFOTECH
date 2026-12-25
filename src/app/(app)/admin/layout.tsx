import Shell from "@/components/app/Shell";
import { requireAdmin } from "@/lib/auth";
import { workFor } from "@/lib/work";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireAdmin();
  return (
    <Shell bell={`${workFor(profile.role)}?tab=alerts`} search="/admin/search" area="Admin" name={profile.full_name || profile.email || "Admin"} nav={[
      ["/admin", "Dashboard"], ["/admin/work", "My Work"],
      "Sales", ["/admin/enquiries", "Leads"], ["/admin/sales", "Sales team"], ["/admin/templates", "Templates"], ["/admin/broadcasts", "Broadcasts"], ["/admin/coupons", "Coupons"], ["/admin/referrals", "Referrals"],
      "Academics", ["/admin/courses", "Courses & tracks"], ["/admin/batches", "Batches"], ["/admin/calendar", "Calendar"], ["/admin/trainers", "Trainers"],
      "Students", ["/admin/students", "Students"], ["/admin/announcements", "Announcements"], ["/admin/support", "Support"], ["/placement-cell", "Placements"],
      "Finance", ["/admin/payments", "Payments"], ["/admin/dues", "Dues"], ["/accounts", "Accounts"],
      "Website", ["/admin/blog", "Blog"], ["/admin/media", "Media"], ["/admin/brochures", "Brochures"], ["/admin/testimonials", "Testimonials"], ["/admin/jobs", "Job postings"], ["/admin/content", "Website content"],
      "People", ["/admin/team", "Team"], ["/admin/org", "Org chart"], ["/hr", "HR"], ["/operations", "Operations"], ["/admin/rules", "Rules"],
      "Insights", ["/admin/reports", "Reports"], ["/admin/history", "History"]]}>
      {children}
    </Shell>
  );
}
