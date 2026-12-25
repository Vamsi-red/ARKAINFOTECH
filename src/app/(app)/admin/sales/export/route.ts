import { NextResponse, type NextRequest } from "next/server";
import { sheet, type Cell } from "@/lib/sheet";
import { getSession } from "@/lib/auth";
import { LEVELS, periodOf, periodStats } from "@/lib/sales-team";

// Admin only: one row per salesperson for a month, quarter or financial year (₹, collections before GST).
export async function GET(req: NextRequest) {
  const { profile } = await getSession();
  if (profile?.role !== "admin") return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const q = req.nextUrl.searchParams, p = periodOf(q.get("period") ?? q.get("month"));
  const rows = await periodStats(p.months);
  const r = (p: number) => (p / 100).toFixed(2);
  const sheetRows: Cell[][] = ([["Period", "Salesperson", "Email", "Level", "Reports to", "Leads", "Contacted", "Avg first contact (min)", "Calls", "Won", "Collected", "Target", "Enrolments", "Enrolment target", "Incentive", "Paid out"],
    ...rows.map((x) => [p.label, x.name, x.email, LEVELS[x.level], rows.find((b) => b.id === x.reportsTo)?.name ?? "Admin", x.leads, x.contacted, x.firstContactMins ?? "", x.calls, x.won, r(x.collected), r(x.targetRevenue), x.enrols, x.targetEnrols, r(x.incentive), x.paidOut != null ? r(x.paidOut) : ""])]);
  return sheet(req, sheetRows, `sales-${p.key.slice(0, 7)}`);
}
