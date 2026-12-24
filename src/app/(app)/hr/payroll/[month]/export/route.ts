import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { toCsv } from "@/lib/enquiry-query";

// HR and admins: one month's payslips as a sheet (for the bank transfer and the PF / ESI returns). Rupees.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ month: string }> }) {
  const { profile } = await getSession();
  if (profile?.role !== "admin" && profile?.role !== "hr") return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const { month } = await params;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "bad month" }, { status: 400 });
  const db = createAdminClient();
  const { data: slips } = await db.from("payslips").select("*").eq("month", `${month}-01`);
  const { data: people } = slips?.length ? await db.from("profiles").select("id, full_name, email, employee_code").in("id", slips.map((s) => s.user_id)) : { data: [] };
  const r = (p: number) => p / 100;
  const csv = toCsv([["Month", "Employee ID", "Name", "Days", "Loss of pay", "Basic", "HRA", "Special", "Incentive", "Bonus", "Gross", "PF", "ESI", "Professional tax", "TDS", "Other deduction", "Take-home", "Employer PF", "Employer ESI", "Note"],
    ...(slips ?? []).map((s) => { const p = people?.find((x) => x.id === s.user_id);
      return [month, p?.employee_code ?? "", p?.full_name || p?.email || "", s.days, Number(s.lop), r(s.basic), r(s.hra), r(s.special), r(s.incentive), r(s.bonus), r(s.gross), r(s.pf), r(s.esi), r(s.pt), r(s.tds), r(s.other_deduction), r(s.net), r(s.employer_pf), r(s.employer_esi), s.note ?? ""]; })]);
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="payroll-${month}.csv"` } });
}
