import "server-only";
import { createAdminClient } from "./supabase/admin";
import { pickOwner } from "./assign";
import { getAttribution } from "./attribution";
import { sendEmail, siteUrl } from "./email";
import { OPEN_STAGES } from "./stages";
import { notify } from "./notify";
import { todayIST } from "./enquiry-query";

const rs = (paise: number) => "₹" + (paise / 100).toLocaleString("en-IN");

const stamp = (t: string) => `[${new Date().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })} · Website] ${t}`;

// Someone signed in and opened checkout but hasn't paid (yet): make sure a counsellor sees them, tagged Hot. With `pending` (the
// morning after an unfinished checkout) the lead also moves to Payment pending, on today's call list, with that note. Returns the lead.
export async function noteCheckout(p: { id: string; full_name: string; email: string | null; phone: string | null }, course: { id: string; title: string }, pending?: string) {
  const db = createAdminClient();
  const { data: paid } = await db.from("enrolments").select("id").eq("student_id", p.id).eq("course_id", course.id).eq("status", "active").maybeSingle();
  if (paid) return null;
  const who = [`student_id.eq.${p.id}`, p.email ? `email.ilike.${p.email.replace(/[,()*%\\]/g, "")}` : "", p.phone ? `phone.eq.${p.phone.replace(/[,()*%\\]/g, "")}` : ""].filter(Boolean).join(",");
  const { data: lead } = await db.from("enquiries").select("id, status, hot, notes, owner_id").eq("course_id", course.id).or(who).neq("status", "enrolled").order("created_at", { ascending: false }).limit(1).maybeSingle();
  const chase = pending ? { status: "payment_pending" as const, lost_reason: null, next_follow_up: todayIST() } : {};
  if (lead) {
    if (!pending && lead.hot && lead.status !== "closed") return lead; // already flagged: don't spam the log on every refresh
    await db.from("enquiries").update({
      hot: true, student_id: p.id, ...(lead.status === "closed" ? { status: "interested" as const, lost_reason: null } : {}), ...chase,
      notes: [stamp(pending ?? (lead.status === "closed" ? "Came back and opened checkout (reopened)" : "Opened checkout")), lead.notes].filter(Boolean).join("\n").slice(0, 20000),
    }).eq("id", lead.id);
    return lead;
  }
  const { data } = await db.from("enquiries").insert({
    name: p.full_name || p.email || "Student", phone: p.phone && p.phone.replace(/\D/g, "").length >= 6 ? p.phone.slice(0, 20) : "not given",
    email: p.email, course_id: course.id, course_label: course.title, student_id: p.id, source: "checkout", hot: true,
    message: "Opened checkout but hasn't paid yet", notes: stamp(pending ?? "Opened checkout"), ...(await getAttribution()), owner_id: await pickOwner(course.id), ...chase,
  }).select("id, status, hot, notes, owner_id").single();
  return data;
}

// The morning job: checkouts that were opened (a Razorpay order made, or the payment failed) 3 hours to 3 days ago and are
// still unpaid. Once per student and course (the bell's key, which goes with the bell after 60 days): a bell and email to the
// student with a link back to checkout, and their lead moves to Payment pending with a bell to its salesperson.
// Course checkouts only: renewals have their own reminders and payment links belong to the salesperson who sent them.
export async function chaseCheckouts() {
  const db = createAdminClient(), site = siteUrl();
  const { data } = await db.from("payments").select("student_id, amount, profiles!payments_student_id_fkey(id, full_name, email, phone, role, is_demo), courses(id, title, slug, published)")
    .in("status", ["created", "failed"]).eq("renewal", false).is("link_code", null)
    .lt("created_at", new Date(Date.now() - 3 * 36e5).toISOString()).gte("created_at", new Date(Date.now() - 3 * 864e5).toISOString())
    .order("created_at", { ascending: false });
  const seen = new Set<string>();
  let n = 0;
  for (const p of data ?? []) {
    const s = p.profiles, c = p.courses, k = `${p.student_id}:${c?.id}`;
    if (!s || !c?.published || s.role !== "student" || s.is_demo || seen.has(k)) continue;
    seen.add(k);
    const { data: done } = await db.from("enrolments").select("id").eq("student_id", s.id).eq("course_id", c.id).eq("status", "active").maybeSingle();
    if (done) continue; // paid on another try, or enrolled by the team
    const url = `/checkout/${c.slug}`, title = `Finish enrolling in ${c.title}`;
    if (!(await notify([{ user_id: s.id, title, body: "Your seat is booked once the payment goes through.", url, key: `checkout:${k}` }])).length) continue;
    n++;
    if (s.email) await sendEmail(s.email, title, [`Hi ${s.full_name || "there"},`,
      `You started enrolling in ${c.title} but the payment didn't go through. Your details are saved, so it only takes a minute to finish.`,
      "Stuck on something, or want to pay another way? Just reply to this email.",
    ], { label: "Finish enrolling", url: `${site}${url}` });
    const lead = await noteCheckout(s, c, `Didn't finish paying ${rs(p.amount)}; reminder email sent`);
    const { data: owner } = lead?.owner_id ? await db.from("profiles").select("role").eq("id", lead.owner_id).maybeSingle() : { data: null };
    if (owner) await notify([{ user_id: lead!.owner_id!, title: `${s.full_name || s.email || "A student"} didn't finish paying for ${c.title}`,
      body: "They've had a reminder email. A quick call often closes it.", url: `/${owner.role === "admin" ? "admin" : "sales"}/enquiries/${lead!.id}`, key: `checkout:${k}:owner` }]);
  }
  return n;
}

// Paid: their leads for this course (or general enquiries without a course) are won.
export async function markLeadsWon(studentId: string, courseId: string) {
  await createAdminClient().from("enquiries").update({ status: "enrolled", hot: false, lost_reason: null }).eq("student_id", studentId).or(`course_id.eq.${courseId},course_id.is.null`).neq("status", "enrolled");
}

// A new batch opened: email everyone on this course's waitlist and flag them Hot for the counsellors.
export async function notifyWaitlist(courseId: string, batchName: string, startsOn: string) {
  const db = createAdminClient();
  const { data: wl } = await db.from("enquiries").select("id, name, email, notes, courses(title, slug)").eq("course_id", courseId).eq("source", "waitlist").in("status", OPEN_STAGES);
  const day = new Date(startsOn + "T00:00:00+05:30").toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
  for (const w of wl ?? []) {
    await db.from("enquiries").update({ hot: true, notes: [stamp(`New batch opened: ${batchName} (${day})`), w.notes].filter(Boolean).join("\n").slice(0, 20000) }).eq("id", w.id);
    if (w.email) await sendEmail(w.email, `A new ${w.courses?.title} batch is open`, [`Hi ${w.name},`, `You asked to be told when there's a seat. A new batch, “${batchName}”, starts on ${day}. Seats are limited.`],
      { label: "Book your seat", url: `${siteUrl()}/courses/${w.courses?.slug}#batches` });
  }
  return wl?.length ?? 0;
}

// Same phone already has an open lead (not enrolled) for this course, or a general one: add a note to it instead of a duplicate.
// Returns true when it merged. Closed leads reopen, since they came back.
export async function mergeRepeat(phone: string, courseId: string | null, what: string) {
  const db = createAdminClient();
  const q = db.from("enquiries").select("id, status, notes").eq("phone", phone).neq("status", "enrolled").order("created_at", { ascending: false }).limit(1);
  const { data: lead } = await (courseId ? q.or(`course_id.eq.${courseId},course_id.is.null`) : q).maybeSingle();
  if (!lead) return false;
  await db.from("enquiries").update({
    ...(lead.status === "closed" ? { status: "new" as const, lost_reason: null } : {}),
    notes: [stamp(`Enquired again: ${what}${lead.status === "closed" ? " (reopened)" : ""}`), lead.notes].filter(Boolean).join("\n").slice(0, 20000),
  }).eq("id", lead.id);
  return true;
}
