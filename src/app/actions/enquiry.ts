"use server";
import { mergeRepeat } from "@/lib/hot-lead";
import { z } from "@/lib/zod-friendly";
import { createAdminClient } from "@/lib/supabase/admin";
import { adminInbox, sendEmail, siteUrl } from "@/lib/email";
import { getAttribution } from "@/lib/attribution";
import { pickOwner } from "@/lib/assign";
import { HUMAN_ERROR, isHuman } from "@/lib/turnstile";

const schema = z.object({
  name: z.string().trim().min(2, "Please enter your name").max(120),
  phone: z.string().trim().regex(/^[+\d][\d\s-]{5,18}$/, "Please enter a valid phone number"),
  email: z.union([z.literal(""), z.email("Please enter a valid email").max(200)]),
  course_id: z.union([z.literal(""), z.uuid()]),
  message: z.string().trim().max(2000),
  website: z.string().max(0), // honeypot: real people leave it empty
  source: z.enum(["website", "offer", "waitlist"]).catch("website"),
});

export type EnquiryState = { ok: boolean; error?: string; courseLabel?: string; name?: string; values?: Record<string, string> } | null;

export async function submitEnquiry(_prev: EnquiryState, form: FormData): Promise<EnquiryState> {
  const values = Object.fromEntries(["name", "phone", "email", "course_id", "message"].map((k) => [k, String(form.get(k) ?? "").slice(0, 2000)]));
  const parsed = schema.safeParse(Object.fromEntries(["name", "phone", "email", "course_id", "message", "website", "source"].map((k) => [k, String(form.get(k) ?? "")])));
  if (!parsed.success) {
    if (parsed.error.issues.some((i) => i.path[0] === "website")) return { ok: true }; // bot: pretend success
    return { ok: false, error: parsed.error.issues[0].message, values };
  }
  const v = parsed.data;
  if (!(await isHuman(form))) return { ok: false, error: HUMAN_ERROR, values };
  const db = createAdminClient();

  // ponytail: duplicate guard by phone (2 min); put a real rate limiter in front if spam appears
  const since = new Date(Date.now() - 2 * 60_000).toISOString();
  const { count } = await db.from("enquiries").select("id", { count: "exact", head: true }).eq("phone", v.phone).gte("created_at", since);
  let courseLabel = "";
  if (v.course_id) {
    const { data } = await db.from("courses").select("title").eq("id", v.course_id).maybeSingle();
    courseLabel = data?.title ?? "";
  }
  if (!count) {
    const merged = await mergeRepeat(v.phone, v.course_id || null, `${v.source} form${courseLabel ? ` (${courseLabel})` : ""}${v.message ? `: ${v.message}` : ""}`.slice(0, 400));
    const { error } = merged ? { error: null } : await db.from("enquiries").insert({
      name: v.name, phone: v.phone, email: v.email || null, course_id: v.course_id || null,
      course_label: courseLabel || null, message: v.message || null, source: v.source, ...(await getAttribution()), owner_id: await pickOwner(v.course_id || null),
    });
    if (error) return { ok: false, error: "Something went wrong. Please try again or message us on WhatsApp.", values };
    await Promise.all([
      sendEmail(v.email, "We got your enquiry | Arka Infotech", [`Hi ${v.name},`,
        `Thanks for your interest${courseLabel ? ` in ${courseLabel}` : ""}. Our team will call or WhatsApp you on ${v.phone} soon.`,
        "Meanwhile, you can browse every course and its syllabus on our website."], { label: "View courses", url: `${siteUrl()}/courses` }),
      sendEmail(adminInbox(), `New enquiry: ${v.name}${courseLabel ? ` · ${courseLabel}` : ""}`, [`${v.name} · ${v.phone}${v.email ? ` · ${v.email}` : ""}`,
        ...(v.message ? [`Message: ${v.message}`] : []), "Follow up within 24 hours."], { label: "Open enquiries", url: `${siteUrl()}/admin/enquiries?status=new` }),
    ]);
  }
  return { ok: true, courseLabel, name: v.name };
}
