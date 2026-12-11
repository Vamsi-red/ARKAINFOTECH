import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { adminInbox, sendEmail, siteUrl } from "@/lib/email";
import { todayIST } from "@/lib/enquiry-query";

// Daily (vercel.json cron, 9:00 IST). Vercel sends "Authorization: Bearer $CRON_SECRET".
// 1) Arka: leads due for follow-up today (or new and untouched 24h+). 2) Students: "your batch starts in 2 days".
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const db = createAdminClient();
  const today = todayIST();
  const { data } = await db.from("enquiries").select("name, phone, course_label, next_follow_up, status, created_at").not("status", "in", "(enrolled,closed)")
    .or(`next_follow_up.lte.${today},and(status.eq.new,created_at.lt.${new Date(Date.now() - 864e5).toISOString()})`).order("next_follow_up", { nullsFirst: true }).limit(100);
  const due = data ?? [];
  if (due.length) {
    await sendEmail(adminInbox(), `${due.length} lead${due.length === 1 ? "" : "s"} to follow up today`, [
      "These leads are waiting for a call or WhatsApp:",
      ...due.map((e) => `• ${e.name} · ${e.phone} · ${e.course_label ?? "general"} · ${e.next_follow_up ? (e.next_follow_up < today ? `overdue since ${e.next_follow_up}` : "due today") : "new, not contacted yet"}`),
    ], { label: "Open leads", url: `${siteUrl()}/admin/enquiries?due=1` });
  }

  const inTwo = new Date(Date.parse(today) + 2 * 864e5).toISOString().slice(0, 10);
  const { data: starting } = await db.from("enrolments").select("profiles(full_name, email), courses(title, slug), batches!inner(name, starts_on, schedule)")
    .eq("status", "active").eq("batches.starts_on", inTwo);
  for (const e of starting ?? []) {
    await sendEmail(e.profiles?.email ?? "", `Your ${e.courses?.title} batch starts in 2 days`, [
      `Hi ${e.profiles?.full_name || "there"},`,
      `Your batch “${e.batches.name}” starts on ${new Date(inTwo).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}${e.batches.schedule ? ` (${e.batches.schedule})` : ""}.`,
      "Your course materials are ready in the student portal. See you in class!",
    ], { label: "Open my course", url: `${siteUrl()}/portal/courses/${e.courses?.slug}` });
  }
  return NextResponse.json({ ok: true, followUps: due.length, batchReminders: starting?.length ?? 0 });
}
