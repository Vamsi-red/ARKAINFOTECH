import { NextResponse, type NextRequest } from "next/server";
import { sheet, type Cell } from "@/lib/sheet";
import { getSession } from "@/lib/auth";
import { todayIST } from "@/lib/enquiry-query";
import { attendanceMonth } from "@/lib/hr";
import { has } from "@/lib/roles";

// HR and admins: one row per team member for the month.
export async function GET(req: NextRequest) {
  const { profile } = await getSession();
  if (profile?.role !== "admin" && !has(profile, "hr")) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const m = req.nextUrl.searchParams.get("month") ?? "";
  const month = /^\d{4}-\d{2}$/.test(m) ? m : todayIST().slice(0, 7);
  const rows = await attendanceMonth(month);
  const sheetRows: Cell[][] = ([["Month", "Employee ID", "Name", "Department", "Present", "Late", "Left early", "Half day", "From home", "Leave days", "Absent"], ...rows.map((r) => [month, r.code, r.name, r.dept, r.present, r.late, r.early, r.half, r.wfh, r.leave, r.absent])]);
  return sheet(req, sheetRows, `attendance-${month}`);
}
