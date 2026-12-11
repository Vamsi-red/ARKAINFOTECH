import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { adminInbox, sendEmail, siteUrl } from "@/lib/email";

// Daily (vercel.json cron, 9:00 IST): emails Arka a list of enquiries still "new" after 24 hours.
// Vercel sends "Authorization: Bearer $CRON_SECRET" when CRON_SECRET is set.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const db = createAdminClient();
  const { data } = await db.from("enquiries").select("name, phone, course_label, source, created_at").eq("status", "new")
    .lt("created_at", new Date(Date.now() - 24 * 3600e3).toISOString()).order("created_at").limit(100);
  const rows = data ?? [];
  if (rows.length) {
    await sendEmail(adminInbox(), `${rows.length} enquir${rows.length === 1 ? "y" : "ies"} waiting more than 24 hours`, [
      "These people haven't been contacted yet:",
      ...rows.map((e) => `• ${e.name} · ${e.phone} · ${e.course_label ?? "general"}${e.source === "syllabus" ? " (downloaded syllabus)" : ""} · since ${new Date(e.created_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}`),
    ], { label: "Open enquiries", url: `${siteUrl()}/admin/enquiries?status=new` });
  }
  return NextResponse.json({ ok: true, overdue: rows.length });
}
