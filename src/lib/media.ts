import "server-only";
import { createAdminClient } from "./supabase/admin";

// Everything on the site that can point at an uploaded file, with a human label, so Media can show
// "Used by: …" and refuse to delete a file still in use. Uses the admin client on purpose: managers
// can't read every table (e.g. placements), and a file must never look unused just because of who is looking.
// ponytail: loads all text each time; fine for a few hundred rows, index it if the blog grows huge.
export type Usage = { label: string; text: string }[];

// An image uploaded to our public bucket, in this folder (e.g. "community/<user id>"): shown inline, and the only kind of
// screenshot a portfolio project keeps.
const PUBLIC = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1/object/public/public-media/`;
export const isOurImage = (u: string | null | undefined, folder: string) => !!u && u.startsWith(`${PUBLIC}${folder}/`) && !u.includes("..") && /\.(webp|png|jpe?g|gif|avif)$/i.test(u);

export async function mediaUsage(): Promise<Usage> {
  const db = createAdminClient();
  const [courses, tracks, trainers, placements, posts, content, batches, resources, sessions, broadcasts, prep, community, portfolios] = await Promise.all([
    db.from("courses").select("title, image_url, syllabus_pdf_url, sample_url, description"),
    db.from("tracks").select("name, image_url"),
    db.from("trainers").select("name, photo_url"),
    db.from("placements").select("name, photo_url, company, company_logo_url"),
    db.from("posts").select("title, cover_url, body"),
    db.from("site_content").select("key, value"),
    db.from("batches").select("name, group_url"),
    db.from("course_resources").select("title, url, body"),
    db.from("class_sessions").select("title, recording_url"),
    db.from("broadcasts").select("subject, body"),
    db.from("career_resources").select("title, url"),
    db.from("discussion_posts").select("title, url"),
    db.from("portfolios").select("slug, projects"),
  ]);
  const u: Usage = [];
  for (const c of courses.data ?? []) {
    u.push({ label: `Course image: ${c.title}`, text: c.image_url ?? "" }, { label: `Brochure: ${c.title}`, text: c.syllabus_pdf_url ?? "" },
      { label: `Course page: ${c.title}`, text: `${c.sample_url ?? ""} ${c.description ?? ""}` });
  }
  for (const t of tracks.data ?? []) u.push({ label: `Track image: ${t.name}`, text: t.image_url ?? "" });
  for (const t of trainers.data ?? []) u.push({ label: `Trainer photo: ${t.name}`, text: t.photo_url ?? "" });
  for (const p of placements.data ?? []) u.push({ label: `Placement photo: ${p.name}`, text: p.photo_url ?? "" }, { label: `Company logo: ${p.company}`, text: p.company_logo_url ?? "" });
  for (const p of posts.data ?? []) u.push({ label: `Blog: ${p.title}`, text: `${p.cover_url ?? ""} ${p.body ?? ""}` });
  for (const s of content.data ?? []) u.push({ label: `Website content: ${s.key}`, text: JSON.stringify(s.value) });
  for (const b of batches.data ?? []) u.push({ label: `Batch: ${b.name}`, text: b.group_url ?? "" });
  for (const r of resources.data ?? []) u.push({ label: `Course material: ${r.title}`, text: `${r.url ?? ""} ${r.body ?? ""}` });
  for (const s of sessions.data ?? []) u.push({ label: `Class recording: ${s.title ?? "class"}`, text: s.recording_url ?? "" });
  for (const b of broadcasts.data ?? []) u.push({ label: `Broadcast: ${b.subject}`, text: b.body ?? "" });
  for (const r of prep.data ?? []) u.push({ label: `Placement prep: ${r.title}`, text: r.url ?? "" });
  for (const p of community.data ?? []) u.push({ label: `Community post: ${p.title}`, text: p.url ?? "" });
  for (const p of portfolios.data ?? []) u.push({ label: `Portfolio: ${p.slug}`, text: JSON.stringify(p.projects) });
  return u.filter((x) => x.text);
}

// Labels of everything that uses this storage path (empty = safe to delete). De-duplicated.
export const usedBy = (usage: Usage, path: string) => [...new Set(usage.filter((x) => x.text.includes(path)).map((x) => x.label))];
