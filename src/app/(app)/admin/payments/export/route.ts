import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { allRows } from "@/lib/accounts";
import { toCsv } from "@/lib/enquiry-query";

const STATUSES = ["created", "paid", "failed", "refunded"] as const;
export async function GET(req: NextRequest) {
  const { profile } = await getSession();
  if (profile?.role !== "admin" && profile?.role !== "accounts") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const sp = req.nextUrl.searchParams;
  const sb = createAdminClient(); // role checked above
  let q = sb.from("payments").select("*, courses(title), profiles!payments_student_id_fkey(full_name, email, phone)").order("created_at", { ascending: false });
  const st = sp.get("status") as (typeof STATUSES)[number] | null;
  if (st && STATUSES.includes(st)) q = q.eq("status", st);
  const from = sp.get("from"), to = sp.get("to");
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) q = q.gte("created_at", `${from}T00:00:00+05:30`);
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) q = q.lte("created_at", `${to}T23:59:59+05:30`);
  const data = await allRows((a, b) => q.range(a, b));
  const csv = toCsv([["Date (IST)", "Student", "Email", "Phone", "Course", "Receipt", "Amount (INR)", "GST in it (INR)", "Status", "Method", "Order ID", "Payment ID"], ...(data ?? []).map((p) => [
    new Date(p.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }), p.profiles?.full_name, p.profiles?.email, p.profiles?.phone, p.courses?.title,
    p.receipt_no ? `ARKA-${p.receipt_no}` : "", p.amount / 100, p.gst_amount / 100, p.status === "created" ? "pending" : p.status, p.method, p.razorpay_order_id, p.razorpay_payment_id])]);
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="arka-payments-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } });
}
