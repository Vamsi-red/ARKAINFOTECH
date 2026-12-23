import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { toCsv } from "@/lib/enquiry-query";
import { isMonth, LEVELS, monthOf, monthRange, monthStats } from "@/lib/sales-team";

// Admin only: one row per salesperson for the month (₹, collections before GST).
export async function GET(req: NextRequest) {
  const { profile } = await getSession();
  if (profile?.role !== "admin") return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const m = req.nextUrl.searchParams.get("month");
  const month = isMonth(m) ? m : monthOf();
  const rows = await monthStats(month);
  const r = (p: number) => (p / 100).toFixed(2);
  const csv = toCsv([["Month", "Salesperson", "Email", "Level", "Reports to", "Leads", "Contacted", "Avg first contact (min)", "Calls", "Won", "Collected", "Target", "Enrolments", "Enrolment target", "Incentive", "Paid out"],
    ...rows.map((x) => [monthRange(month).label, x.name, x.email, LEVELS[x.level], rows.find((b) => b.id === x.reportsTo)?.name ?? "Admin", x.leads, x.contacted, x.firstContactMins ?? "", x.calls, x.won, r(x.collected), r(x.targetRevenue), x.enrols, x.targetEnrols, r(x.incentive), x.paidOut != null ? r(x.paidOut) : ""])]);
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="sales-${month.slice(0, 7)}.csv"` } });
}
