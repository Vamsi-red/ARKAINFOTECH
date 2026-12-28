"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "@/lib/zod-friendly";
import { myTree, requireAdminWrite, requireFinance, requireLeadsWrite } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { adminInbox, sendEmail, siteUrl } from "@/lib/email";
import { linkOfInstalment, settleManual } from "@/lib/payments";
import { spread } from "@/lib/periods";
import { below, CALL_OUTCOMES, DEFAULT_RULES, LEVELS, levelOf, rank, salesTeam, SOURCES, isMonth, monthOf, periodOf, type SalesRules } from "@/lib/sales-team";
import { linkPaid } from "@/lib/register";
import { istStamp } from "@/lib/hr";
import { meetingWhen } from "@/lib/work";
import { MEETING_KINDS, STAGE_LABEL } from "@/lib/stages";
import { plainTitle } from "@/lib/branches";
import { enrolIn } from "@/lib/enrol";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const go = (to: string, msg: string, kind: "ok" | "error" = "ok"): never => {
  const [path, hash] = to.split("#");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`);
};
const stamp = (who: string, text: string) =>
  `[${new Date().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })} · ${who}] ${text}`;
const plusDays = (n: number) => new Date(Date.parse(todayIST()) + n * 864e5).toISOString().slice(0, 10);

/* ---------- Phase 2: daily selling ---------- */

// One-tap call outcome: logs the call, moves new → contacted, sets the next follow-up.
// A meeting with a lead (counselling, demo, campus visit): listed on the lead and in My Work, with the 9:00 reminder.
// It becomes the next follow-up, and a lead not that far along moves to Counselling.
export async function meetLead(form: FormData) {
  const { profile, base } = await requireLeadsWrite();
  const id = str(form, "id"), here = `${base}/enquiries/${id}#meetings`, at = str(form, "starts_at"), minutes = Number(str(form, "minutes")), kind = str(form, "kind");
  if (!isId(id)) redirect(`${base}/enquiries`);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at) || Number.isNaN(Date.parse(`${at}:00Z`))) go(here, "Pick a date and time.", "error");
  if (![15, 30, 45, 60, 90, 120].includes(minutes) || !(kind in MEETING_KINDS)) go(here, "Pick the kind of meeting and how long it runs.", "error");
  const sb = await createClient();
  const { data: e } = await sb.from("enquiries").select("name, status, notes").eq("id", id).maybeSingle(); // RLS: only leads they can see
  if (!e) redirect(`${base}/enquiries`);
  const startsAt = istStamp(at.slice(0, 10), at.slice(11, 16)), place = str(form, "place").slice(0, 500) || null;
  const { error } = await createAdminClient().from("meetings").insert({ title: `${MEETING_KINDS[kind]} with ${e.name}`, starts_at: startsAt, minutes, place,
    agenda: str(form, "agenda").slice(0, 2000) || null, created_by: profile.id, enquiry_id: id });
  if (error) go(here, "Could not set up the meeting. Please try again.", "error");
  const status = ["new", "contacted", "interested"].includes(e.status) ? "counselling" as const : e.status;
  const text = `${MEETING_KINDS[kind]} set for ${meetingWhen(startsAt)}${place ? ` · ${place}` : ""}${status !== e.status ? ` · Moved ${STAGE_LABEL[e.status]} → ${STAGE_LABEL[status]}` : ""}`;
  await sb.from("enquiries").update({ status, next_follow_up: at.slice(0, 10), notes: [stamp(profile.full_name || "Sales", text), e.notes].filter(Boolean).join("\n").slice(0, 20000) }).eq("id", id);
  revalidatePath(`${base}/enquiries`);
  go(here, `Meeting set for ${meetingWhen(startsAt)}. It's in your My Work meetings too.`);
}

export async function logCall(form: FormData) {
  const { profile, base } = await requireLeadsWrite();
  const id = str(form, "id"), outcome = str(form, "outcome"), here = `${base}/enquiries/${id}`;
  if (!isId(id) || !(outcome in CALL_OUTCOMES)) redirect(`${base}/enquiries`);
  const sb = await createClient();
  const { data: e } = await sb.from("enquiries").select("status, notes, next_follow_up").eq("id", id).maybeSingle(); // RLS: only leads they can see
  if (!e) redirect(`${base}/enquiries`);
  const note = str(form, "note").slice(0, 500), cb = str(form, "callback");
  if (outcome === "callback" && !/^\d{4}-\d{2}-\d{2}$/.test(cb)) go(`${here}#calls`, "Pick the call-back date.", "error");
  const db = createAdminClient();
  const { count: triesToday } = await db.from("call_logs").select("id", { count: "exact", head: true }).eq("enquiry_id", id).in("outcome", ["no_answer", "busy"]).gte("created_at", `${todayIST()}T00:00:00+05:30`);
  await db.from("call_logs").insert({ enquiry_id: id, user_id: profile.id, outcome, note: note || null });
  // no answer / busy: try again later today, then tomorrow; connected: check back in 2 days
  const follow = outcome === "callback" ? cb : outcome === "connected" ? (e.next_follow_up && e.next_follow_up > todayIST() ? e.next_follow_up : plusDays(2))
    : outcome === "wrong_number" ? null : (triesToday ?? 0) >= 1 ? plusDays(1) : todayIST();
  const status = e.status === "new" && outcome !== "wrong_number" ? "contacted" as const : e.status;
  const text = `Call: ${CALL_OUTCOMES[outcome]}${outcome === "callback" ? ` (${cb})` : ""}${note ? ` · ${note}` : ""}`;
  await sb.from("enquiries").update({ status, next_follow_up: follow, notes: [stamp(profile.full_name || "Sales", text), e.notes].filter(Boolean).join("\n").slice(0, 20000) }).eq("id", id);
  revalidatePath(`${base}/enquiries`);
  if (form.get("next") === "1") redirect(`${base === "/admin" ? "/admin/enquiries" : "/sales/next"}?skip=${id}`);
  go(`${here}#calls`, `Logged: ${CALL_OUTCOMES[outcome]}.${follow ? ` Next follow-up ${follow === todayIST() ? "later today" : follow}.` : ""}`);
}

const leadSchema = z.object({
  name: z.string().trim().min(2, "Enter their name").max(120),
  phone: z.string().trim().regex(/^[+\d][\d\s-]{5,18}$/, "Enter a valid phone number"),
  email: z.union([z.literal(""), z.email("Enter a valid email").max(200)]),
  course_id: z.union([z.literal(""), z.uuid()]),
  source: z.enum(Object.keys(SOURCES) as [string, ...string[]]),
  college: z.string().trim().max(160),
  note: z.string().trim().max(2000),
});

// Walk-ins, phone calls, college visits, referrals: assigned to whoever adds them. Duplicate phones are caught.
export async function quickAdd(form: FormData) {
  const { profile, base, isLead, isAdmin } = await requireLeadsWrite();
  const here = `${base === "/admin" ? "/admin/enquiries" : "/sales/add"}`;
  const p = leadSchema.safeParse(Object.fromEntries(["name", "phone", "email", "course_id", "source", "college", "note"].map((k) => [k, str(form, k)])));
  if (!p.success) go(here, p.error.issues[0].message, "error");
  const v = p.data!;
  const digits = v.phone.replace(/\D/g, "").slice(-10);
  const db = createAdminClient();
  const { data: dup } = await db.from("enquiries").select("id, owner_id, profiles!enquiries_owner_id_fkey(full_name)").ilike("phone", `%${digits.slice(0, 5)}%${digits.slice(5)}`).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (dup) {
    if (isAdmin || !dup.owner_id || dup.owner_id === profile.id || (isLead && ((await myTree(false)) ?? []).includes(dup.owner_id))) go(`${base}/enquiries/${dup.id}`, "This phone number is already a lead, so we opened it instead.");
    go(here, `This phone number is already a lead of ${dup.profiles?.full_name || "another team member"}. Ask them or your team leader.`, "error");
  }
  const { data: c } = v.course_id ? await db.from("courses").select("title").eq("id", v.course_id).maybeSingle() : { data: null };
  const { data: e, error } = await db.from("enquiries").insert({
    name: v.name, phone: v.phone, email: v.email || null, course_id: v.course_id || null, course_label: c?.title ?? null, college: v.college || null,
    message: v.note || null, source: v.source, channel: v.source === "referral" ? "referral" : "direct", owner_id: profile.id,
    notes: stamp(profile.full_name || "Sales", `Added (${SOURCES[v.source]})`),
  }).select("id").single();
  if (error || !e) go(here, "Could not save the lead. Please try again.", "error");
  revalidatePath(`${base}/enquiries`);
  go(`${base}/enquiries/${e!.id}`, "Lead added and assigned to you.");
}

export async function toggleLeave() {
  const { profile } = await requireLeadsWrite();
  await createAdminClient().from("profiles").update({ on_leave: !profile.on_leave }).eq("id", profile.id);
  revalidatePath("/sales");
  go("/sales", profile.on_leave ? "Welcome back: you'll get new leads again." : "You're on leave: no new leads will be assigned to you.");
}

const cashSchema = z.object({
  student_id: z.uuid(), course_id: z.uuid({ message: "Pick the course" }), instalment_id: z.union([z.literal(""), z.uuid()]),
  amount: z.coerce.number().positive("Enter the amount received").max(10_000_000),
  method: z.enum(["cash", "upi", "bank", "card", "other"]), reference: z.string().trim().max(120), note: z.string().trim().max(300),
});

// Money taken in person: waits for an admin to confirm before it counts or a receipt goes out.
export async function logCash(form: FormData) {
  const { profile, isAdmin } = await requireLeadsWrite();
  const back = "/sales/collections";
  const p = cashSchema.safeParse(Object.fromEntries(["student_id", "course_id", "instalment_id", "amount", "method", "reference", "note"].map((k) => [k, str(form, k)])));
  if (!p.success) go(back, p.error.issues[0].message, "error");
  const v = p.data!;
  if (!isAdmin) { // only for students on a lead they can see
    const { data: mine } = await (await createClient()).from("enquiries").select("id").eq("student_id", v.student_id).limit(1).maybeSingle();
    if (!mine) go(back, "You can only log payments for your own students.", "error");
  }
  const db = createAdminClient();
  await db.from("cash_logs").insert({ ...v, instalment_id: v.instalment_id || null, amount: Math.round(v.amount * 100), reference: v.reference || null, note: v.note || null, logged_by: profile.id });
  const { data: s } = await db.from("profiles").select("full_name").eq("id", v.student_id).maybeSingle();
  await sendEmail(adminInbox(), `Confirm payment: ₹${v.amount.toLocaleString("en-IN")} from ${s?.full_name ?? "a student"}`, [
    `${profile.full_name || "A salesperson"} logged ₹${v.amount.toLocaleString("en-IN")} (${v.method}${v.reference ? `, ref ${v.reference}` : ""}). It counts once you confirm it.`,
  ], { label: "Confirm on Dues", url: `${siteUrl()}/admin/dues#cash` });
  revalidatePath(back);
  go(back, "Logged. It counts (and the receipt goes out) once an admin confirms it.");
}

export async function decideCash(form: FormData) {
  const { profile } = await requireFinance(); // admins and Accounts
  const id = str(form, "id"), ok = str(form, "decision") === "confirm", back = profile.role === "admin" ? "/admin/dues#cash" : "/accounts/dues#cash";
  if (!isId(id)) redirect(back);
  const db = createAdminClient();
  const { data: c } = await db.from("cash_logs").select("*").eq("id", id).eq("status", "pending").maybeSingle();
  if (!c) go(back, "Already handled.");
  if (!ok) {
    await db.from("cash_logs").update({ status: "rejected", decided_by: profile.id, decided_at: new Date().toISOString() }).eq("id", id);
    revalidatePath("/admin/dues"); revalidatePath("/accounts/dues");
    go(back, "Marked as not received.");
  }
  const linkCode = await linkOfInstalment(c!.instalment_id);
  const { data: pay, error } = await db.from("payments").insert({
    student_id: c!.student_id, course_id: c!.course_id, amount: c!.amount, list_amount: c!.amount, currency: "INR", status: "paid", provider: "manual",
    method: c!.method, reference: c!.reference, notes: c!.note, recorded_by: profile.id, paid_at: c!.created_at, link_code: linkCode, credited_to: c!.logged_by,
  }).select("id, receipt_no").single();
  if (error || !pay) go(back, error?.message ?? "Could not record the payment.", "error");
  await settleManual(pay!.id, c!.student_id, c!.course_id, c!.instalment_id, linkCode);
  await db.from("cash_logs").update({ status: "confirmed", payment_id: pay!.id, decided_by: profile.id, decided_at: new Date().toISOString() }).eq("id", id);
  const { data: s } = await db.from("profiles").select("full_name, email").eq("id", c!.student_id).single();
  await sendEmail(s?.email ?? "", `Payment received, receipt ARKA-${pay!.receipt_no}`, [
    `Hi ${s?.full_name || "there"},`, `We've received your payment of ₹${(c!.amount / 100).toLocaleString("en-IN")}. Thank you!`, "Your receipt is in your student portal.",
  ], { label: "View receipt", url: `${siteUrl()}/receipt/${pay!.id}` });
  revalidatePath("/admin/dues"); revalidatePath("/accounts/dues");
  go(back, `Confirmed. Receipt ARKA-${pay!.receipt_no} sent.`);
}

/* ---------- Phase 3: team control ---------- */

export async function decideLink(form: FormData) {
  const { profile, isLead, isAdmin, base } = await requireLeadsWrite();
  const code = str(form, "code"), id = str(form, "enquiry_id"), ok = str(form, "decision") === "approve";
  const back = str(form, "back") === "team" ? `${base === "/admin" ? "/admin/sales" : "/sales/team"}#approvals` : `${base}/enquiries/${id}#reg-links`;
  if (!isLead) go(back, "Only a team leader or admin can approve discounts.", "error");
  const db = createAdminClient();
  if (!isAdmin) { // leaders decide only for links made by their own team
    const { data: l } = await db.from("registration_links").select("created_by").eq("code", code).maybeSingle();
    if (!l?.created_by || !((await myTree(false)) ?? []).includes(l.created_by)) go(back, "This link was made outside your team.", "error");
  }
  await db.from("registration_links").update({ approval: ok ? "approved" : "rejected", approved_by: profile.id }).eq("code", code).eq("approval", "needed");
  revalidatePath(`${base}/enquiries/${id}`);
  go(back, ok ? "Discount approved: the link works now." : "Discount rejected: the link won't accept payment.");
}

export async function saveTargets(form: FormData) {
  await requireAdminWrite();
  const p = periodOf(str(form, "period") || str(form, "month")), back = `/admin/sales?period=${p.key}#targets`;
  const db = createAdminClient();
  const num = (k: string, unit: number) => Math.max(0, Math.round((Number(str(form, k)) || 0) * unit));
  const members = form.getAll("member").map(String).filter(isId);
  let rows: { user_id: string; month: string; revenue: number; enrolments: number }[];
  if (p.kind === "month") rows = members.map((id) => ({ user_id: id, month: p.key, revenue: num(`rev:${id}`, 100), enrolments: Math.floor(num(`enr:${id}`, 1)) }));
  else {
    // a quarter or year total: what the months already over don't cover is spread evenly over the rest
    const open = p.months.filter((m) => m >= monthOf());
    if (!open.length) go(back, `${p.label} is over. To change a target, pick one of its months.`, "error");
    const { data: cur } = await db.from("sales_targets").select("*").in("month", p.months).in("user_id", members.length ? members : ["00000000-0000-0000-0000-000000000000"]);
    rows = members.flatMap((id) => {
      const mine = (cur ?? []).filter((t) => t.user_id === id), sum = (k: "revenue" | "enrolments", past = false) => mine.filter((t) => !past || !open.includes(t.month)).reduce((a, t) => a + t[k], 0);
      const rev = num(`rev:${id}`, 100), enr = Math.floor(num(`enr:${id}`, 1));
      if (rev === sum("revenue") && enr === sum("enrolments")) return []; // unchanged: keep each month as it is
      const r = spread(Math.max(0, rev - sum("revenue", true)), open.length, 100), e = spread(Math.max(0, enr - sum("enrolments", true)), open.length, 1);
      const keep = (m: string, k: "revenue" | "enrolments") => mine.find((t) => t.month === m)?.[k] ?? 0;
      return open.map((m, i) => ({ user_id: id, month: m, revenue: rev === sum("revenue") ? keep(m, "revenue") : r[i], enrolments: enr === sum("enrolments") ? keep(m, "enrolments") : e[i] }));
    });
  }
  const { error } = rows.length ? await db.from("sales_targets").upsert(rows, { onConflict: "user_id,month" }) : { error: null };
  if (error) go(back, error.message, "error");
  revalidatePath("/admin/sales"); revalidatePath("/sales");
  go(back, rows.length ? "Targets saved." : "No targets changed.");
}

export async function saveRules(form: FormData) {
  await requireAdminWrite();
  const num = (k: keyof SalesRules, max: number) => Math.min(max, Math.max(0, Number(str(form, k)) || 0));
  const value: SalesRules = { base_pct: num("base_pct", 100), bonus_pct: num("bonus_pct", 100), per_enrol: num("per_enrol", 1e6), per_enrol_after: Math.floor(num("per_enrol_after", 1000)), sla_hours: num("sla_hours", 720), discount_pct: num("discount_pct", 100) };
  const { error } = await createAdminClient().from("admin_settings").upsert({ key: "sales_rules", value: { ...DEFAULT_RULES, ...value } }, { onConflict: "key" });
  if (error) go("/admin/sales#rules", error.message, "error");
  revalidatePath("/admin/sales");
  go("/admin/sales#rules", "Rules saved.");
}

export async function markPayout(form: FormData) {
  const { profile } = await requireAdminWrite();
  const user = str(form, "user_id"), month = str(form, "month"), back = `/admin/sales?month=${month}#report`;
  if (!isId(user) || !isMonth(month)) redirect("/admin/sales");
  const db = createAdminClient();
  if (str(form, "undo") === "1") {
    const { data: gone } = await db.from("incentive_payouts").delete().eq("user_id", user).eq("month", month).is("expense_id", null).select("user_id");
    if (!gone?.length) go(back, "Accounts paid this one: delete its Sales incentives expense in Accounts → Expenses to undo it.", "error");
  }
  else await db.from("incentive_payouts").upsert({ user_id: user, month, amount: Math.max(0, Math.round(Number(str(form, "amount")))), paid_by: profile.id }, { onConflict: "user_id,month" });
  revalidatePath("/admin/sales");
  go(back, str(form, "undo") === "1" ? "Payout undone." : "Incentive marked as paid.");
}

// Sales hierarchy: level and who they report to (someone of a higher level; a Sales Manager reports to Admin), plus leave.
export async function setMemberFlags(form: FormData) {
  await requireAdminWrite();
  const id = str(form, "id"), back = "/admin/team#sales";
  if (!isId(id)) redirect("/admin/team");
  const level = levelOf(str(form, "level")), boss = str(form, "reports_to");
  const team = await salesTeam();
  if (level === "sm" && boss) go(back, "A Sales Manager reports to Admin.", "error");
  if (level !== "sm" && boss) {
    const b = team.find((m) => m.id === boss);
    if (!b || b.id === id) go(back, "Pick who they report to.", "error");
    if (rank(b!.level) <= rank(level)) go(back, `${b!.name} must be at a higher level than ${LEVELS[level]}.`, "error");
    if (below(team, id).includes(boss)) go(back, `${b!.name} already reports to this person.`, "error");
  }
  // people who reported to them must stay below them: anyone now at the same level or higher moves up a line
  const under = team.filter((m) => m.reportsTo === id && rank(m.level) >= rank(level));
  const db = await createClient(); // the admin's own client (RLS lets admins edit profiles), so Reporting changes shows who did it
  const { error } = await db.from("profiles").update({ sales_level: level, is_team_lead: level !== "bda", reports_to: level === "sm" ? null : boss || null, on_leave: form.get("on_leave") === "on" }).eq("id", id).eq("role", "counsellor");
  if (error) go(back, error.message, "error");
  if (under.length) await db.from("profiles").update({ reports_to: level === "sm" ? null : boss || null }).in("id", under.map((m) => m.id));
  revalidatePath("/admin/team"); revalidatePath("/admin/sales");
  go(back, under.length ? `Saved. Moved up a line, as they're now at the same level or higher: ${under.map((m) => m.name).join(", ")}.` : "Saved.");
}

// Part-paid enrolment where a lower fee was agreed: count what's paid as the full fee → course unlocks now.
// Admins and team leads for any lead; a salesperson for their own leads.
export async function acceptPaidAsFull(form: FormData) {
  const { profile, isLead, base } = await requireLeadsWrite();
  const code = str(form, "code"), id = str(form, "enquiry_id"), back = `${base}/enquiries/${id}#reg-links`;
  if (!isId(id) || !/^[A-Z0-9]{6,12}$/.test(code)) redirect(`${base}/enquiries`);
  const { data: lead } = await (await createClient()).from("enquiries").select("id, owner_id").eq("id", id).maybeSingle(); // RLS: leads they can see
  if (!lead || (!isLead && lead.owner_id !== profile.id)) go(back, "Only the lead's salesperson, a team lead or an admin can do this.", "error");
  const db = createAdminClient();
  const { data: l } = await db.from("registration_links").select("code, fee, payment_id").eq("code", code).eq("enquiry_id", id).maybeSingle();
  const { data: last } = await db.from("payments").select("id, student_id, course_id").eq("link_code", code).eq("status", "paid").order("paid_at", { ascending: false }).limit(1).maybeSingle();
  if (!l || l.payment_id || !last) go(back, "Nothing to accept: no part payment on this link.", "error");
  const paid = await linkPaid(code);
  await db.from("registration_links").update({ fee: paid }).eq("code", code);
  await settleManual(last!.id, last!.student_id, last!.course_id, null, code); // balance 0 → enrols in every course, clears the due
  const { data: s } = await db.from("profiles").select("full_name, email").eq("id", last!.student_id).single();
  await sendEmail(s?.email ?? "", "Your course is unlocked", [`Hi ${s?.full_name || "there"},`, "Your fee is complete and your course is now open in your student portal. Happy learning!"],
    { label: "Open my courses", url: `${siteUrl()}/portal/courses` });
  revalidatePath(`${base}/enquiries/${id}`);
  go(back, `Accepted ₹${(paid / 100).toLocaleString("en-IN")} as the full fee. The course is unlocked and the student has been emailed.`);
}

// The registration page shows each course once (its Self-Paced version). After payment the lead's salesperson, a team lead
// or an admin moves the student to the version they agreed, e.g. DevOps (Self-Paced) → DevOps (Mentor-Led). The new
// enrolment keeps the payment; the payment, and a part payment's lock, now name the new course (so refunds and
// balances follow it), and the lead's notes say who moved it.
export async function switchVersion(form: FormData) {
  const { profile, isLead, base } = await requireLeadsWrite();
  const id = str(form, "enquiry_id"), enr = str(form, "enrolment_id"), to = str(form, "course_id"), back = `${base}/enquiries/${id}#versions`;
  if (!isId(id) || !isId(enr) || !isId(to)) redirect(`${base}/enquiries`);
  const { data: lead } = await (await createClient()).from("enquiries").select("owner_id, student_id, notes").eq("id", id).maybeSingle(); // RLS: leads they can see
  if (!lead?.student_id || (!isLead && lead.owner_id !== profile.id)) go(back, "Only the lead's salesperson, a team lead or an admin can do this.", "error");
  const sid = lead!.student_id!, db = createAdminClient();
  const [{ data: e }, { data: c }] = await Promise.all([
    db.from("enrolments").select("id, course_id, payment_id, source, courses(title)").eq("id", enr).eq("student_id", sid).eq("status", "active").maybeSingle(),
    db.from("courses").select("id, title").eq("id", to).eq("published", true).maybeSingle()]);
  const from = e?.courses?.title ?? "";
  if (!e || !c || c.id === e.course_id || plainTitle(c.title) !== plainTitle(from)) go(back, "Pick another version of the same course.", "error");
  const err = await enrolIn(db, sid, [{ course_id: c!.id, payment_id: e!.payment_id }], e!.source === "payment" ? "payment" : "manual");
  if (err) go(back, err, "error");
  await db.from("enrolments").update({ status: "revoked" }).eq("id", e!.id);
  const swap = (ids: string[] | null) => (ids ?? []).map((x) => (x === e!.course_id ? c!.id : x));
  if (e!.payment_id) {
    const { data: p } = await db.from("payments").select("course_id, course_ids").eq("id", e!.payment_id).maybeSingle();
    if (p) await db.from("payments").update({ course_id: p.course_id === e!.course_id ? c!.id : p.course_id, course_ids: p.course_ids && swap(p.course_ids) }).eq("id", e!.payment_id);
  }
  const { data: pays } = await db.from("payments").select("link_code").eq("student_id", sid).not("link_code", "is", null);
  const codes = [...new Set((pays ?? []).map((p) => p.link_code!))];
  const { data: links } = codes.length ? await db.from("registration_links").select("code, course_ids").in("code", codes).contains("course_ids", [e!.course_id]) : { data: [] };
  for (const l of links ?? []) await db.from("registration_links").update({ course_ids: swap(l.course_ids) }).eq("code", l.code);
  await db.from("enquiries").update({ notes: [stamp(profile.full_name || "Sales", `Moved the student from ${from} to ${c!.title}`), lead!.notes].filter(Boolean).join("\n").slice(0, 20000) }).eq("id", id);
  revalidatePath(`${base}/enquiries/${id}`);
  go(back, `Moved to ${c!.title}.${/mentor/i.test(c!.title) ? " Put them in a batch next (Admin → Batches)." : ""}`);
}
