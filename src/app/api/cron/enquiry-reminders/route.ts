import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { adminInbox, sendEmail, siteUrl } from "@/lib/email";
import { todayIST } from "@/lib/enquiry-query";
import { completionRule } from "@/lib/progress";
import { eligibleInBatch, issueCertificates } from "@/lib/certificates";
import { daysLeft, monthOf, monthStats, sweepStaleLeads } from "@/lib/sales-team";
import { workAlerts } from "@/lib/alerts";
import { automation } from "@/lib/rules";
import { notify } from "@/lib/notify";
import { niceDay } from "@/lib/hr";
import { chaseCheckouts } from "@/lib/hot-lead";

// Daily (vercel.json cron, 9:00 IST). Vercel sends "Authorization: Bearer $CRON_SECRET".
// 1) Arka: leads due for follow-up today (or new and untouched 24h+). 2) Students: "your batch starts in 2 days".
// 3) Students: fee due in 2 days, and overdue 1 and 7 days after.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const db = createAdminClient();
  const today = todayIST(), rules = await automation(); // Admin → Rules: each rule on/off and its number
  const { data } = !rules.lead_digest.on ? { data: [] } : await db.from("enquiries").select("name, phone, course_label, next_follow_up, status, created_at").not("status", "in", "(enrolled,closed)")
    .or(`next_follow_up.lte.${today},and(status.eq.new,created_at.lt.${new Date(Date.now() - 864e5).toISOString()})`).order("next_follow_up", { nullsFirst: true }).limit(100);
  const due = data ?? [];
  if (due.length) {
    await sendEmail(adminInbox(), `${due.length} lead${due.length === 1 ? "" : "s"} to follow up today`, [
      "These leads are waiting for a call or WhatsApp:",
      ...due.map((e) => `• ${e.name} · ${e.phone} · ${e.course_label ?? "general"} · ${e.next_follow_up ? (e.next_follow_up < today ? `overdue since ${e.next_follow_up}` : "due today") : "new, not contacted yet"}`),
    ], { label: "Open leads", url: `${siteUrl()}/admin/enquiries?due=1` });
  }

  const ahead = (d: number) => new Date(Date.parse(today) + d * 864e5).toISOString().slice(0, 10);
  const startsOn = ahead(rules.batch_start.n), dueOn = ahead(rules.fee_before.n);
  const { data: starting } = !rules.batch_start.on ? { data: [] } : await db.from("enrolments").select("profiles(full_name, email), courses(title, slug), batches!inner(name, starts_on, schedule)")
    .eq("status", "active").eq("batches.starts_on", startsOn);
  for (const e of starting ?? []) {
    await sendEmail(e.profiles?.email ?? "", `Your ${e.courses?.title} batch starts in ${rules.batch_start.n === 1 ? "1 day" : `${rules.batch_start.n} days`}`, [
      `Hi ${e.profiles?.full_name || "there"},`,
      `Your batch “${e.batches.name}” starts on ${new Date(startsOn).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}${e.batches.schedule ? ` (${e.batches.schedule})` : ""}.`,
      "Your course materials are ready in the student portal. See you in class!",
    ], { label: "Open my course", url: `${siteUrl()}/portal/courses/${e.courses?.slug}` });
  }
  // 3) Fee instalments: remind the student a few days before; tell Arka what's overdue.
  const { data: soon } = !rules.fee_before.on ? { data: [] } : await db.from("instalments").select("amount, due_on, profiles!instalments_student_id_fkey(full_name, email), courses(title)")
    .is("payment_id", null).eq("due_on", dueOn);
  const money = (p: number) => "₹" + (p / 100).toLocaleString("en-IN");
  for (const d of soon ?? []) {
    await sendEmail(d.profiles?.email ?? "", `Fee reminder: ${money(d.amount)} due on ${dueOn}`, [
      `Hi ${d.profiles?.full_name || "there"},`, `A friendly reminder that your ${d.courses?.title} instalment of ${money(d.amount)} is due on ${dueOn}.`,
      "Pay by UPI or bank transfer as before and reply with the reference, or message us on WhatsApp. Thank you!",
    ], { label: "My payments", url: `${siteUrl()}/portal/payments` });
  }
  // 3b) Course access: "ends in N days" and "ended yesterday" (bell + email; the key stops a second bell on a re-run)
  if (rules.access_end.on) {
    const endsOn = ahead(rules.access_end.n), ended = new Date(Date.parse(today) - 864e5).toISOString().slice(0, 10);
    const { data: ending } = await db.from("enrolments").select("id, access_until, student_id, profiles(full_name, email), courses(title, slug, renewal_fee)").eq("status", "active").in("access_until", [endsOn, ended]);
    for (const e of ending ?? []) {
      const over = e.access_until === ended, url = `/portal/courses/${e.courses?.slug}`, renew = e.courses?.renewal_fee ? "Renew online from the course page to keep going." : "Reply or ask us through Help & support to extend it.";
      const title = over ? `Your access to ${e.courses?.title} has ended` : `Your access to ${e.courses?.title} ends on ${niceDay(e.access_until!)}`;
      const fresh = await notify([{ user_id: e.student_id, title, body: renew, url, key: `access:${e.id}:${e.access_until}:${over ? "ended" : "soon"}` }]);
      if (fresh.length) await sendEmail(e.profiles?.email ?? "", title, [`Hi ${e.profiles?.full_name || "there"},`,
        over ? `Your access to ${e.courses?.title} ended yesterday. Your progress, notes and certificate are kept.` : `Your access to ${e.courses?.title} ends on ${niceDay(e.access_until!)}.`, renew], { label: over ? "Renew access" : "Open my course", url: `${siteUrl()}${url}` });
    }
  }
  // ...and nudge the student the day after and a week after a missed due date (twice at most, no state needed)
  const ago = (d: number) => new Date(Date.parse(today) - d * 864e5).toISOString().slice(0, 10);
  const { data: missed } = !rules.fee_overdue.on ? { data: [] } : await db.from("instalments").select("amount, due_on, profiles!instalments_student_id_fkey(full_name, email), courses(title)")
    .is("payment_id", null).in("due_on", [ago(1), ago(7)]);
  for (const d of missed ?? []) {
    await sendEmail(d.profiles?.email ?? "", `Fee overdue: ${money(d.amount)} was due on ${d.due_on}`, [
      `Hi ${d.profiles?.full_name || "there"},`, `Your ${d.courses?.title} instalment of ${money(d.amount)} was due on ${d.due_on} and we haven't received it yet.`,
      "Please pay by UPI or bank transfer as before and reply with the reference, or message us on WhatsApp if you need more time. Already paid? Just send us the reference and we'll update it.",
    ], { label: "My payments", url: `${siteUrl()}/portal/payments` });
  }
  const { data: late } = !rules.fee_overdue.on ? { data: [] } : await db.from("instalments").select("amount").is("payment_id", null).lt("due_on", today);
  if (late?.length) {
    await sendEmail(adminInbox(), `${late.length} fee instalment${late.length === 1 ? "" : "s"} overdue (${money(late.reduce((a, d) => a + d.amount, 0))})`,
      ["Send a reminder from the Dues page."], { label: "Open dues", url: `${siteUrl()}/admin/dues` });
  }
  // 3c) Checkouts opened yesterday (or up to 3 days ago) and not paid: remind the student, hand the lead to its salesperson.
  const checkouts = rules.checkout.on ? await chaseCheckouts() : 0;
  // 4) Today's classes: remind the batch and its trainer (with the join link).
  const dayStart = `${today}T00:00:00+05:30`, dayEnd = `${today}T23:59:59+05:30`;
  const { data: classes } = !rules.class_today.on ? { data: [] } : await db.from("class_sessions").select("starts_at, title, meet_url, batch_id, batches(name, trainer_id, courses(title, slug))").is("cancelled_at", null).gte("starts_at", dayStart).lte("starts_at", dayEnd);
  let classMails = 0;
  for (const c of classes ?? []) {
    const time = new Date(c.starts_at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
    const { data: people } = await db.from("enrolments").select("profiles(full_name, email, class_reminders)").eq("batch_id", c.batch_id).eq("status", "active");
    const { data: tr } = c.batches?.trainer_id ? await db.from("profiles").select("full_name, email, class_reminders").eq("id", c.batches.trainer_id).maybeSingle() : { data: null };
    for (const p of [...(people ?? []).map((x) => x.profiles), tr]) {
      if (!p?.email || !p.class_reminders) continue; // they turned class emails off in their settings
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
  // 6) Sales: reassign leads nobody contacted in time, then a morning digest for each salesperson.
  const reassigned = await sweepStaleLeads(true);
  const month = monthOf(), stats = await monthStats(month), left = daysLeft(month);
  const { data: mineDue } = await db.from("enquiries").select("owner_id, name, phone, course_label, next_follow_up, status").not("status", "in", "(enrolled,closed)")
    .in("owner_id", stats.map((r) => r.id).concat("00000000-0000-0000-0000-000000000000"))
    .or(`next_follow_up.lte.${today},and(status.eq.new,created_at.lt.${new Date(Date.now() - 864e5).toISOString()})`).limit(1000);
  let digests = 0;
  const { data: quiet } = await db.from("profiles").select("id").eq("daily_email", false); // turned the morning summary off
  for (const r of stats.filter((x) => rules.sales_digest.on && !x.onLeave && x.email && !quiet?.some((q) => q.id === x.id))) {
    const list = (mineDue ?? []).filter((d) => d.owner_id === r.id);
    const gap = Math.max(0, r.targetRevenue - r.collected);
    await sendEmail(r.email, `Today: ${list.length} follow-up${list.length === 1 ? "" : "s"}${r.targetRevenue ? ` · ${Math.round((r.collected / r.targetRevenue) * 100)}% of target` : ""}`, [
      `Good morning ${r.name.split(" ")[0]},`,
      r.targetRevenue ? `This month: ${money(r.collected)} of ${money(r.targetRevenue)} collected, ${r.enrols} enrolment${r.enrols === 1 ? "" : "s"}.${gap ? ` ${money(gap)} to go in ${left} day${left === 1 ? "" : "s"}.` : " Target reached!"}` : `This month: ${money(r.collected)} collected, ${r.enrols} enrolment${r.enrols === 1 ? "" : "s"}.`,
      ...(list.length ? ["Leads to call today:", ...list.slice(0, 15).map((d) => `• ${d.name} · ${d.phone} · ${d.course_label ?? "general"} · ${d.next_follow_up ? (d.next_follow_up < today ? `overdue since ${d.next_follow_up}` : "due today") : "new, not contacted yet"}`), ...(list.length > 15 ? [`…and ${list.length - 15} more.`] : [])] : ["No follow-ups due today. Pick up unassigned leads or chase collections."]),
    ], { label: "Start calling", url: `${siteUrl()}/sales/next` });
    digests++;
  }
  // 7) Work alerts: tasks and meetings today, missed check-ins and reports, probation ending, students missing classes.
  const alerts = await workAlerts(today, rules);
  return NextResponse.json({ ok: true, checkouts, alerts, reassigned, digests, classMails, certificates: certs, followUps: due.length, batchReminders: starting?.length ?? 0, feeReminders: soon?.length ?? 0, overdueReminders: missed?.length ?? 0, overdueFees: late?.length ?? 0 });
}
