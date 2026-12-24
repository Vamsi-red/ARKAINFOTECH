import "server-only";
import { createClient } from "./supabase/server";
import { siteUrl } from "./email";
import { inr } from "./catalog";
import { todayIST } from "./enquiry-query";
import { firstName, type TemplateVars } from "./templates";
import type { Tpl } from "@/components/app/WhatsAppPicker";

const day = (d: string) => new Date(d + "T00:00:00+05:30").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

// Templates + per-course facts ({fee}, {batch}, {link}) for filling WhatsApp, SMS and email messages on staff screens.
export async function messageContext() {
  const sb = await createClient();
  const [{ data: t }, { data: courses }, { data: batches }] = await Promise.all([
    sb.from("message_templates").select("id, name, body, subject").order("sort_order").order("created_at"),
    sb.from("courses").select("id, title, fee, slug"),
    sb.from("batches").select("course_id, starts_on").eq("published", true).gte("starts_on", todayIST()).order("starts_on"),
  ]);
  const templates: Tpl[] = t ?? [];
  const vars = (p: { name?: string | null; courseId?: string | null; courseLabel?: string | null; dueAmount?: number; dueOn?: string }): TemplateVars => {
    const c = (courses ?? []).find((x) => x.id === p.courseId);
    const b = (batches ?? []).find((x) => x.course_id === p.courseId);
    return {
      name: firstName(p.name), course: c?.title ?? p.courseLabel ?? "", fee: c ? inr(c.fee) : "",
      batch: b ? day(b.starts_on) : "", link: c ? `${siteUrl()}/courses/${c.slug}` : siteUrl(),
      due_amount: p.dueAmount ? inr(p.dueAmount / 100) : "", due_date: p.dueOn ? day(p.dueOn) : "",
    };
  };
  return { templates, vars };
}
