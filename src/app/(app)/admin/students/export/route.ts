import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/enquiry-query";

export async function GET(req: NextRequest) {
  const { profile } = await getSession();
  if (profile?.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const sb = await createClient();
  let q = sb.from("profiles").select("*, enrolments(status, courses(title))").eq("role", "student").order("created_at", { ascending: false });
  const term = (req.nextUrl.searchParams.get("q") ?? "").replace(/[%,()*\\]/g, " ").trim().slice(0, 80);
  if (term) q = q.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
  const { data } = await q;
  const csv = toCsv([["Joined (IST)", "Name", "Email", "Phone", "Active courses"], ...(data ?? []).map((s) => [
    new Date(s.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }), s.full_name, s.email, s.phone,
    s.enrolments.filter((e) => e.status === "active").map((e) => e.courses?.title).join("; ")])]);
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="arka-students-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } });
}
