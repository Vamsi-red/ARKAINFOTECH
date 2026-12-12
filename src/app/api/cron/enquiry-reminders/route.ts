import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { adminInbox, sendEmail, siteUrl } from "@/lib/email";
import { todayIST } from "@/lib/enquiry-query";
import { completionRule } from "@/lib/progress";
import { eligibleInBatch, issueCertificates } from "@/lib/certificates";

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
  // 4) Today's classes: remind the batch and its trainer (with the join link).
  const dayStart = `${today}T00:00:00+05:30`, dayEnd = `${today}T23:59:59+05:30`;
  const { data: classes } = await db.from("class_sessions").select("starts_at, title, meet_url, batch_id, batches(name, trainer_id, courses(title, slug))").gte("starts_at", dayStart).lte("starts_at", dayEnd);
  let classMails = 0;
  for (const c of classes ?? []) {
    const time = new Date(c.starts_at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
    const { data: people } = await db.from("enrolments").select("profiles(full_name, email)").eq("batch_id", c.batch_id).eq("status", "active");
    const { data: tr } = c.batches?.trainer_id ? await db.from("profiles").select("full_name, email").eq("id", c.batches.trainer_id).maybeSingle() : { data: null };
    for (const p of [...(people ?? []).map((x) => x.profiles), tr]) {
      if (!p?.email) continue;
      await sendEmail(p.email, `Class today at ${time}: ${c.batches?.courses?.title}`, [
        `Hi ${p.full_name || "there"},`, `Reminder: ${c.batches?.courses?.title} (${c.batches?.name}) has a class today at ${time} IST${c.title ? `: ${c.title}` : ""}.`,
        c.meet_url ? "Use the button below to join on time." : "The joining link will be on your course page.",
      ], c.meet_url ? { label: "Join the class", url: c.meet_url } : { label: "Open my course", url: `${siteUrl()}/portal/courses/${c.batches?.courses?.slug}` });
      classMails++;
    }
  }

  // 5) Automatic certificates for batches that have ended (re-checked daily for 60 days, so late approvals still get one).
  const rule = await completionRule();
  let certs = 0;
  if (rule.auto) {
    const { data: ended } = await db.from("batches").select("id, name, courses(title)").lt("ends_on", today).gte("ends_on", new Date(Date.parse(today) - 60 * 864e5).toISOString().slice(0, 10));
    for (const b of ended ?? []) {
      const n = await issueCertificates(await eligibleInBatch(b.id));
      certs += n;
      if (n) await sendEmail(adminInbox(), `${n} certificate${n === 1 ? "" : "s"} issued: ${b.courses?.title} · ${b.name}`, ["These students met the attendance and assignment rule after the batch ended."], { label: "Open batch", url: `${siteUrl()}/admin/batches/${b.id}` });
    }
  }
  return NextResponse.json({ ok: true, classMails, certificates: certs, followUps: due.length, batchReminders: starting?.length ?? 0, feeReminders: soon?.length ?? 0, overdueFees: late?.length ?? 0 });
}
