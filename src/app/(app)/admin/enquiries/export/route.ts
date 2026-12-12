import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { findEnquiries, toCsv } from "@/lib/enquiry-query";

export async function GET(req: NextRequest) {
  const { profile } = await getSession();
  if (profile?.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const p = req.nextUrl.searchParams;
  const rows = await findEnquiries({ q: p.get("q") ?? "", status: p.get("status") ?? "", course: p.get("course") ?? "", from: p.get("from") ?? "", to: p.get("to") ?? "",
    owner: p.get("owner") ?? "", due: p.get("due") ?? "", channel: p.get("channel") ?? "", source: p.get("source") ?? "", ids: (p.get("ids") ?? "").split(",").filter(Boolean) }, 10000, profile.id);
  const csv = toCsv([["Received (IST)", "Name", "Phone", "Email", "College", "Course", "Message", "Stage", "Owner", "Next follow-up", "Channel", "UTM source", "UTM medium", "UTM campaign", "Referring site", "Notes", "Form"],
    ...rows.map((e) => [new Date(e.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }), e.name, e.phone, e.email, e.college, e.courses?.title ?? e.course_label, e.message, e.status, e.owner?.full_name || e.owner?.email, e.next_follow_up, e.channel, e.utm_source, e.utm_medium, e.utm_campaign, e.referrer, e.notes, e.source])]);
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="arka-enquiries-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } });
}
