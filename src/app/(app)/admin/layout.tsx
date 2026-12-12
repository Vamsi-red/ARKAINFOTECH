import Shell from "@/components/app/Shell";
import { requireAdmin } from "@/lib/auth";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireAdmin();
  return (
    <Shell area="Admin" name={profile.full_name || profile.email || "Admin"} nav={[
      ["/admin", "Dashboard"], ["/admin/enquiries", "Leads"], ["/admin/courses", "Courses"], ["/admin/batches", "Batches"], ["/admin/students", "Students"],
      ["/admin/payments", "Payments"], ["/admin/reports", "Reports"], ["/admin/coupons", "Coupons"], ["/admin/blog", "Blog"], ["/admin/media", "Media"], ["/admin/brochures", "Brochures"], ["/admin/trainers", "Trainers"], ["/admin/testimonials", "Testimonials"], ["/admin/content", "Website content"], ["/admin/team", "Team"], ["/admin/history", "History"]]}>
      {children}
    </Shell>
  );
}
