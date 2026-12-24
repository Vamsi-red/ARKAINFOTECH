import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { toCsv, todayIST } from "@/lib/enquiry-query";
import { peopleReport } from "@/lib/hr-report";

// HR and admins: each person's month (attendance, tasks, reviews, sales) as a sheet. Rupees.
export async function GET(req: NextRequest) {
  const { profile } = await getSession();
  if (profile?.role !== "admin" && profile?.role !== "hr") return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const q = req.nextUrl.searchParams.get("m") ?? "", now = todayIST().slice(0, 7), m = /^\d{4}-\d{2}$/.test(q) && q <= now ? q : now;
  const rows = await peopleReport(m);
  const csv = toCsv([["Month", "Employee ID", "Name", "Department", "Designation", "Status", "Joined", "Days present", "Late", "Absent", "Leave days", "Tasks done (90 days)", "Tasks overdue",
    "Last review", "Last rating", "Average rating", "Reviews", "On an improvement plan", "Recognition (12 months)", "Collected (₹)", "Target (₹)", "Enrolments"],
    ...rows.map((p) => [m, p.code, p.name, p.dept, p.designation, p.status, p.joined ?? "", p.present, p.late, p.absent, p.leave, p.done90, p.overdue, p.lastReview?.period ?? "", p.lastReview?.rating ?? "",
      p.avgRating != null ? p.avgRating.toFixed(1) : "", p.reviews, p.plan ? "yes" : "", p.kudos, p.sales ? p.sales.collected / 100 : "", p.sales ? p.sales.target / 100 : "", p.sales?.enrols ?? ""])]);
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="people-${m}.csv"` } });
}
