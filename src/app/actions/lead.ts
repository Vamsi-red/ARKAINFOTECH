"use server";
import { mergeRepeat } from "@/lib/hot-lead";
import { HUMAN_ERROR, isHuman } from "@/lib/turnstile";
import { z } from "@/lib/zod-friendly";
import { createAdminClient } from "@/lib/supabase/admin";
import { adminInbox, sendEmail, siteUrl } from "@/lib/email";
import { getAttribution } from "@/lib/attribution";
import { brochureLink } from "@/lib/brochure-link";
import { pickOwner } from "@/lib/assign";

const schema = z.object({
  name: z.string().trim().min(2, "Please enter your name").max(120),
  phone: z.string().trim().regex(/^[+\d][\d\s-]{5,18}$/, "Please enter a valid phone number"),
  email: z.email("Please enter a valid email").max(200),
  college: z.string().trim().min(2, "Please enter your college name").max(160),
  course_id: z.uuid(),
  website: z.string().max(0),
});

export type LeadState = { ok: true; syllabus: string; sample: string | null } | { ok: false; error: string; values?: Record<string, string> } | null;

// Free syllabus / sample lesson in exchange for contact details. Saved as an enquiry (source "syllabus").
export async function requestSyllabus(_p: LeadState, form: FormData): Promise<LeadState> {
  const values = Object.fromEntries(["name", "phone", "email", "college"].map((k) => [k, String(form.get(k) ?? "").slice(0, 200)]));
  const parsed = schema.safeParse(Object.fromEntries(["name", "phone", "email", "college", "course_id", "website"].map((k) => [k, String(form.get(k) ?? "")])));
  if (!parsed.success) return parsed.error.issues.some((i) => i.path[0] === "website") ? { ok: false, error: "Please try again.", values } : { ok: false, error: parsed.error.issues[0].message, values };
  const v = parsed.data;
  if (!(await isHuman(form))) return { ok: false, error: HUMAN_ERROR, values };
  const db = createAdminClient();
  const { data: course } = await db.from("courses").select("id, title, slug, syllabus_pdf_url, sample_url, published").eq("id", v.course_id).maybeSingle();
  if (!course?.published) return { ok: false, error: "This course is not available.", values };
  // our own signed link, never the storage address: 2 hours on the page, 7 days in the email
  const syllabus = course.syllabus_pdf_url ? brochureLink(course.id, 2) : `/courses/${course.slug}/syllabus`;
  const emailed = course.syllabus_pdf_url ? brochureLink(course.id, 24 * 7) : syllabus;

  const since = new Date(Date.now() - 2 * 60_000).toISOString();
  const { count } = await db.from("enquiries").select("id", { count: "exact", head: true }).eq("phone", v.phone).eq("course_id", course.id).gte("created_at", since);
  if (!count) {
    if (!(await mergeRepeat(v.phone, course.id, "downloaded the brochure"))) await db.from("enquiries").insert({ name: v.name, phone: v.phone, email: v.email, college: v.college, course_id: course.id, course_label: course.title,
      message: course.sample_url ? "Downloaded the brochure and sample lesson" : "Downloaded the brochure", source: "syllabus", ...(await getAttribution()), owner_id: await pickOwner(course.id) });
    const link = `${siteUrl()}${emailed}`;
    await sendEmail(v.email, `Your ${course.title} brochure`, [`Hi ${v.name},`, `Here is the brochure for ${course.title}.`,
      ...(course.sample_url ? [`Your free sample lesson: ${course.sample_url}`] : []), "Reply to this email or message us on WhatsApp if you have any questions."],
      { label: "Download the brochure", url: link });
    await sendEmail(adminInbox(), `New lead: ${v.name} downloaded the ${course.title} brochure`, [`${v.name} · ${v.phone} · ${v.email}`, `College: ${v.college}`, "Follow up within 24 hours."],
      { label: "Open enquiries", url: `${siteUrl()}/admin/enquiries?status=new` });
  }
  return { ok: true, syllabus, sample: course.sample_url };
}
