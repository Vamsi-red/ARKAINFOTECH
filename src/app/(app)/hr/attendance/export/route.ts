import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { toCsv, todayIST } from "@/lib/enquiry-query";
import { attendanceMonth } from "@/lib/hr";

// HR and admins: one row per team member for the month.
export async function GET(req: NextRequest) {
  const { profile } = await getSession();
  if (profile?.role !== "admin" && profile?.role !== "hr") return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const m = req.nextUrl.searchParams.get("month") ?? "";
  const month = /^\d{4}-\d{2}$/.test(m) ? m : todayIST().slice(0, 7);
  const rows = await attendanceMonth(month);
  const csv = toCsv([["Month", "Employee ID", "Name", "Department", "Present", "Late", "Left early", "From home", "Leave days", "Absent"], ...rows.map((r) => [month, r.code, r.name, r.dept, r.present, r.late, r.early, r.wfh, r.leave, r.absent])]);
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="attendance-${month}.csv"` } });
}
