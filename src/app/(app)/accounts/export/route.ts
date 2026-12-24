import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { toCsv, todayIST } from "@/lib/enquiry-query";
import { PAY_METHODS, allRows, financeYear, fyOf, nextMonthStart } from "@/lib/accounts";

// Admins and Accounts: ?kind=summary&fy=2026 (money by month) or ?kind=expenses&month=2026-12 (every expense dated that month).
export async function GET(req: NextRequest) {
  const { profile } = await getSession();
  if (profile?.role !== "admin" && profile?.role !== "accounts") return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const sp = req.nextUrl.searchParams, rs = (p: number) => p / 100;
  const file = (csv: string, name: string) => new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"`, "Cache-Control": "no-store" } });
  if (sp.get("kind") === "expenses") {
    const m = sp.get("month") ?? "", month = /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : todayIST().slice(0, 7);
    const db = createAdminClient();
    const rows = await allRows((a, b) => db.from("expenses").select("*").gte("spent_on", `${month}-01`).lt("spent_on", nextMonthStart(month)).order("spent_on").order("id").range(a, b));
    const ids = [...new Set(rows.map((e) => e.claimed_by).filter((x): x is string => !!x))];
    const { data: ppl } = ids.length ? await db.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
    const nm = (id: string | null) => { const p = (ppl ?? []).find((x) => x.id === id); return p ? p.full_name || p.email : ""; };
    return file(toCsv([["Date", "Category", "Paid to", "What for", "Amount (INR)", "GST in it (INR)", "Status", "Paid by", "Paid on", "Reference", "Claimed by"],
      ...rows.map((e) => [e.spent_on, e.category, e.payee, e.description, rs(e.amount), rs(e.gst_amount), e.status, PAY_METHODS[e.paid_via as keyof typeof PAY_METHODS] ?? "", e.paid_on, e.reference, nm(e.claimed_by)])]), `expenses-${month}`);
  }
  const current = fyOf(todayIST()), pick = Number(sp.get("fy")), fy = Number.isInteger(pick) && pick <= current && pick >= current - 5 ? pick : current;
  const { rows, total } = await financeYear(fy);
  return file(toCsv([["Month", "Collected (INR)", "GST collected (INR)", "Refunds (INR)", "Spent (INR)", "Salaries (INR)", "GST on expenses (INR)", "Net (INR)"],
    ...[...rows, total].map((r) => [r.month, rs(r.collected), rs(r.gst), rs(r.refunds), rs(r.expenses), rs(r.salaries), rs(r.expenseGst), rs(r.net)])]), `accounts-FY${fy}-${String(fy + 1).slice(2)}`);
}
