import Shell from "@/components/app/Shell";
import { requireAdmin } from "@/lib/auth";
import { workFor } from "@/lib/work";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireAdmin();
  return (
    <Shell bell={`${workFor(profile.role)}?tab=alerts`} search="/admin/search" area="Admin" name={profile.full_name || profile.email || "Admin"} nav={[
      ["/admin", "Dashboard"], ["/admin/work", "My Work"], ["/admin/enquiries", "Leads"], ["/admin/sales", "Sales team"], ["/admin/org", "Org chart"], ["/admin/templates", "Templates"], ["/admin/broadcasts", "Broadcasts"], ["/admin/courses", "Courses & tracks"], ["/admin/batches", "Batches"], ["/admin/calendar", "Calendar"], ["/admin/placements", "Placements"], ["/admin/students", "Students"], ["/admin/announcements", "Announcements"], ["/admin/support", "Support"],
      ["/admin/payments", "Payments"], ["/admin/dues", "Dues"], ["/admin/reports", "Reports"], ["/admin/coupons", "Coupons"], ["/admin/referrals", "Referrals"], ["/admin/blog", "Blog"], ["/admin/media", "Media"], ["/admin/brochures", "Brochures"], ["/admin/trainers", "Trainers"], ["/admin/testimonials", "Testimonials"], ["/admin/jobs", "Job postings"], ["/admin/content", "Website content"], ["/admin/team", "Team"], ["/hr", "HR"], ["/accounts", "Accounts"], ["/admin/history", "History"]]}>
      {children}
    </Shell>
  );
}
