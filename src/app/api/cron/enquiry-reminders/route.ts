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
  // 3) Fee instalments: remind the student 2 days before; tell Arka what's overdue.
  const { data: soon } = await db.from("instalments").select("amount, due_on, profiles!instalments_student_id_fkey(full_name, email), courses(title)")
    .is("payment_id", null).eq("due_on", inTwo);
  const money = (p: number) => "₹" + (p / 100).toLocaleString("en-IN");
  for (const d of soon ?? []) {
    await sendEmail(d.profiles?.email ?? "", `Fee reminder: ${money(d.amount)} due on ${inTwo}`, [
      `Hi ${d.profiles?.full_name || "there"},`, `A friendly reminder that your ${d.courses?.title} instalment of ${money(d.amount)} is due on ${inTwo}.`,
      "Pay by UPI or bank transfer as before and reply with the reference, or message us on WhatsApp. Thank you!",
    ], { label: "My payments", url: `${siteUrl()}/portal/payments` });
  }
  const { data: late } = await db.from("instalments").select("amount").is("payment_id", null).lt("due_on", today);
  if (late?.length) {
    await sendEmail(adminInbox(), `${late.length} fee instalment${late.length === 1 ? "" : "s"} overdue (${money(late.reduce((a, d) => a + d.amount, 0))})`,
      ["Send a reminder from the Dues page."], { label: "Open dues", url: `${siteUrl()}/admin/dues` });
  }
  return NextResponse.json({ ok: true, followUps: due.length, batchReminders: starting?.length ?? 0, feeReminders: soon?.length ?? 0, overdueFees: late?.length ?? 0 });
}
