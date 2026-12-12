import "server-only";
import { createClient } from "./supabase/server";
import { todayIST } from "./enquiry-query";

export type Issue = { href: string; text: string; group: "Courses" | "Trainers" | "Blog" | "Reviews" };

// Gaps that make the public site look unfinished, each with a link to fix it.
export async function contentHealth(base: "/admin" | "/manager"): Promise<Issue[]> {
  const sb = await createClient();
  const [{ data: courses }, { data: links }, { data: batches }, { data: trainers }, { data: posts }, { count: reviews }] = await Promise.all([
    sb.from("courses").select("id, title, published, duration, syllabus_pdf_url, image_url, description, skills, syllabus").order("sort_order"),
    sb.from("course_trainers").select("course_id"),
    sb.from("batches").select("course_id").eq("published", true).gte("starts_on", todayIST()),
    sb.from("trainers").select("id, name, photo_url, bio, published"),
    sb.from("posts").select("id, title, published, cover_url, excerpt, seo_description"),
    sb.from("testimonials").select("id", { count: "exact", head: true }).eq("published", true),
  ]);
  const out: Issue[] = [];
  for (const c of (courses ?? []).filter((c) => c.published)) {
    const at = (hash = "") => `${base}/courses/${c.id}${hash}`;
    if (!c.syllabus_pdf_url) out.push({ group: "Courses", href: `${base}/brochures`, text: `${c.title}: upload a brochure PDF` });
    if (!(batches ?? []).some((b) => b.course_id === c.id)) out.push({ group: "Courses", href: at("#batches"), text: `${c.title}: no upcoming batch` });
    if (!c.image_url) out.push({ group: "Courses", href: at(), text: `${c.title}: add a course image` });
    if (!c.duration) out.push({ group: "Courses", href: at(), text: `${c.title}: add the duration` });
    if ((c.description ?? "").length < 200) out.push({ group: "Courses", href: at(), text: `${c.title}: description is very short` });
    if (!c.skills?.length) out.push({ group: "Courses", href: at(), text: `${c.title}: list the skills taught` });
    if (!Array.isArray(c.syllabus) || !c.syllabus.length) out.push({ group: "Courses", href: at(), text: `${c.title}: add the syllabus modules` });
    if (!(links ?? []).some((l) => l.course_id === c.id)) out.push({ group: "Courses", href: at(), text: `${c.title}: assign a trainer` });
  }
  const shown = (trainers ?? []).filter((t) => t.published);
  if (!shown.length) out.push({ group: "Trainers", href: `${base}/trainers`, text: "Add trainer profiles (the section stays hidden until you do)" });
  for (const t of shown) {
    if (!t.photo_url) out.push({ group: "Trainers", href: `${base}/trainers`, text: `${t.name}: add a photo` });
    if ((t.bio ?? "").length < 60) out.push({ group: "Trainers", href: `${base}/trainers`, text: `${t.name}: write a short bio` });
  }
  const live = (posts ?? []).filter((p) => p.published);
  if (!live.length) out.push({ group: "Blog", href: `${base}/blog/new`, text: "Publish your first blog post" });
  for (const p of live) {
    if (!p.cover_url) out.push({ group: "Blog", href: `${base}/blog/${p.id}`, text: `“${p.title}”: add a cover image` });
    if (!p.seo_description && !p.excerpt) out.push({ group: "Blog", href: `${base}/blog/${p.id}`, text: `“${p.title}”: add a summary for Google` });
  }
  if ((reviews ?? 0) < 3) out.push({ group: "Reviews", href: `${base}/testimonials`, text: `Only ${reviews ?? 0} student review${reviews === 1 ? "" : "s"} shown; aim for at least 3` });
  return out;
}
