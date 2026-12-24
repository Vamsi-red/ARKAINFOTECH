import "server-only";
import { createAdminClient } from "./supabase/admin";
import { pickOwner } from "./assign";
import { getAttribution } from "./attribution";
import { sendEmail, siteUrl } from "./email";
import { OPEN_STAGES } from "./stages";

const stamp = (t: string) => `[${new Date().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })} · Website] ${t}`;

// Someone signed in and opened checkout but hasn't paid (yet): make sure a counsellor sees them, tagged Hot.
export async function noteCheckout(p: { id: string; full_name: string; email: string | null; phone: string | null }, course: { id: string; title: string }) {
  const db = createAdminClient();
  const { data: paid } = await db.from("enrolments").select("id").eq("student_id", p.id).eq("course_id", course.id).eq("status", "active").maybeSingle();
  if (paid) return;
  const who = [`student_id.eq.${p.id}`, p.email ? `email.ilike.${p.email.replace(/[,()*%\\]/g, "")}` : "", p.phone ? `phone.eq.${p.phone.replace(/[,()*%\\]/g, "")}` : ""].filter(Boolean).join(",");
  const { data: lead } = await db.from("enquiries").select("id, status, hot, notes").eq("course_id", course.id).or(who).neq("status", "enrolled").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (lead) {
    if (lead.hot && lead.status !== "closed") return; // already flagged: don't spam the log on every refresh
    await db.from("enquiries").update({
      hot: true, student_id: p.id, ...(lead.status === "closed" ? { status: "interested" as const, lost_reason: null } : {}),
      notes: [stamp(lead.status === "closed" ? "Came back and opened checkout (reopened)" : "Opened checkout"), lead.notes].filter(Boolean).join("\n").slice(0, 20000),
    }).eq("id", lead.id);
    return;
  }
  await db.from("enquiries").insert({
    name: p.full_name || p.email || "Student", phone: p.phone && p.phone.replace(/\D/g, "").length >= 6 ? p.phone.slice(0, 20) : "not given",
    email: p.email, course_id: course.id, course_label: course.title, student_id: p.id, source: "checkout", hot: true,
    message: "Opened checkout but hasn't paid yet", notes: stamp("Opened checkout"), ...(await getAttribution()), owner_id: await pickOwner(course.id),
  });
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
