"use server";
import { enrolIn } from "@/lib/enrol";
// Admin mutations. Every action re-checks the admin role; writes go through the
// signed-in admin's client, so Postgres RLS (is_admin()) is the second guard.
import { AUTOMATION, LIMITS } from "@/lib/rules";
import { teamAccountFor, type GivableRole } from "@/lib/team-account";
import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "@/lib/zod-friendly";
import { homeFor, requireAdminWrite, requireEditorWrite, requireHr, safeNext } from "@/lib/auth";
import { EXTRA_ROLES, areasOf, isExtraRole, type ExtraRole } from "@/lib/roles";
import { sectionChoices, type Area } from "@/lib/menus";
import { fromQuery, readSpec, specQuery } from "@/lib/report-builder";
import { createClient } from "@/lib/supabase/server";
import { CONTENT_SCHEMA, HR_CONTENT } from "@/lib/content-schema";
import { mediaUsage, usedBy } from "@/lib/media";
import { markLeadsWon, notifyWaitlist } from "@/lib/hot-lead";
import { uniqueSlug } from "@/lib/slug";
import { branchOf } from "@/lib/branches";
import type { TablesInsert, TablesUpdate } from "@/lib/database.types";
import { EMPLOYMENT_STATUS, EMPLOYMENT_TYPES, personalDetails } from "@/lib/org";
import { STAFF_ROLES } from "@/lib/hr";
import { LEVELS, levelOf, rank } from "@/lib/sales-team";
import { tell, welcomeToBatch } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail, siteUrl } from "@/lib/email";
import { deleteVideo, isBunnyId } from "@/lib/bunny";

// Redirect back with a flash message; the query goes before any #anchor.
const back = (target: string, msg: string, kind: "ok" | "error" = "ok"): never => {
  const [path, hash] = target.split("#");
  return redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`);
};
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
// which portal a content form was submitted from (admins and managers share the content screens)
const area = (f: FormData) => (f.get("base") === "/manager" ? "/manager" : f.get("base") === "/hr" ? "/hr" : "/admin");
const httpUrl = z.union([z.literal(""), z.url({ protocol: /^https?$/ })]);
const slugify = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);

const SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const isOurPublicFile = (u: string) => !u || u.startsWith(`${SUPABASE}/storage/v1/object/public/public-media/`);

/* ---------------- ordering (drag & drop) ---------------- */
const SORTABLE = { courses: "/courses", tracks: "/courses", trainers: "/trainers", testimonials: "/testimonials" } as const;
export async function reorderRows(form: FormData) {
  await requireEditorWrite();
  const table = str(form, "table") as keyof typeof SORTABLE;
  if (!(table in SORTABLE)) back(`${area(form)}`, "Unknown list", "error");
  const ids = str(form, "ids").split(",").filter((v) => /^[a-z0-9-]{1,80}$/.test(v)).slice(0, 300);
  const sb = await createClient();
  const results = await Promise.all(ids.map((id, i) => table === "tracks"
    ? sb.from("tracks").update({ sort_order: i + 1 }).eq("slug", id)
    : sb.from(table as "courses").update({ sort_order: i + 1 }).eq("id", id))); // same shape for courses/trainers/testimonials
  const failed = results.find((r) => r.error);
  if (failed) back(`${area(form)}${SORTABLE[table]}`, failed.error!.message, "error");
  revalidatePath("/", "layout");
  back(`${area(form)}${SORTABLE[table]}`, "Order saved.");
}

/* ---------------- brochures ---------------- */
// Saves a course brochure and returns (no redirect), so the brochures page saves each row the moment
// its upload finishes, without reloading (a reload would drop other rows still uploading).
export async function setBrochure(id: string, pdf: string | null): Promise<{ ok?: string; error?: string }> {
  await requireEditorWrite();
  if (!/^[0-9a-f-]{36}$/.test(id)) return { error: "Unknown course" };
  if (pdf && (!isOurPublicFile(pdf) || !/\.pdf$/i.test(pdf))) return { error: "Brochure must be a PDF uploaded here" };
  const { error } = await (await createClient()).from("courses").update({ syllabus_pdf_url: pdf }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: pdf ? "Saved. Visitors get this brochure now." : "Brochure removed." };
}

/* ---------------- media library ---------------- */
export async function deleteMedia(form: FormData) {
  await requireEditorWrite();
  const path = str(form, "path"), here = `${area(form)}/media`;
  if (!/^[a-z0-9/._-]{3,200}$/i.test(path) || path.includes("..")) back(here, "Bad file", "error");
  const users = usedBy(await mediaUsage(), path);
  if (users.length) back(here, `Not deleted: it's still used by ${users.slice(0, 3).join(", ")}${users.length > 3 ? ` and ${users.length - 3} more` : ""}. Replace or remove it there first.`, "error");
  const { error } = await (await createClient()).storage.from("public-media").remove([path]);
  if (error) back(here, error.message, "error");
  back(here, "File deleted.");
}

/* ---------------- courses ---------------- */

const courseSchema = z.object({
  title: z.string().min(2, "Title is required").max(160),
  slug: z.string().regex(/^[a-z0-9-]+$/, "Slug can only use a-z, 0-9 and -").max(80),
  track: z.string().min(1, "Pick a track"),
  mode: z.string().min(1).max(40),
  summary: z.string().max(400),
  description: z.string().max(8000),
  fee: z.coerce.number().int("Fee must be whole rupees").min(0).max(10_000_000),
  original_fee: z.union([z.literal("").transform(() => null), z.coerce.number().int().min(0).max(10_000_000)]),
  validity_months: z.union([z.literal("").transform(() => null), z.coerce.number().int("Access: whole months").min(1, "Access: 1 to 60 months").max(60, "Access: 1 to 60 months")]),
  renewal_fee: z.union([z.literal("").transform(() => null), z.coerce.number().int("Renewal fee: whole rupees").min(1).max(10_000_000)]),
  duration: z.string().max(80),
  image_url: httpUrl,
  sample_url: httpUrl.transform((u) => u || null),
  sort_order: z.coerce.number().int().default(0),
  seo_title: z.string().max(70, "Google title: keep it under 70 characters").transform((t) => t || null),
  seo_description: z.string().max(170, "Google description: keep it under 170 characters").transform((t) => t || null),
});

// "Title: description" per line → [{title, description}]
const parseSyllabus = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
  const i = l.indexOf(":");
  return i > 0 ? { title: l.slice(0, i).trim(), description: l.slice(i + 1).trim() } : { title: l, description: "" };
});
const list = (text: string) => text.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);

export async function saveCourse(form: FormData) {
  await requireEditorWrite();
  const id = str(form, "id");
  const raw = Object.fromEntries(["title", "slug", "track", "mode", "summary", "description", "fee", "original_fee", "validity_months", "renewal_fee", "duration", "image_url", "sample_url", "sort_order", "seo_title", "seo_description"].map((k) => [k, str(form, k)]));
  if (!raw.slug) raw.slug = slugify(raw.title);
  raw.image_url = str(form, "image_upload") || raw.image_url;
  const here = id ? `${area(form)}/courses/${id}` : `${area(form)}/courses/new`;
  const parsed = courseSchema.safeParse(raw);
  if (!parsed.success) back(here, parsed.error!.issues[0].message, "error");
  const v = parsed.data!;
  const sb = await createClient();
  const wantedSlug = v.slug;
  v.slug = await uniqueSlug(sb, "courses", v.slug, id || undefined);
  const row: TablesInsert<"courses"> = {
    ...v, skills: list(str(form, "skills")), included: list(str(form, "included")),
    syllabus: parseSyllabus(str(form, "syllabus")), published: form.get("published") === "on",
  };
  const pdf = str(form, "syllabus_pdf_url");
  if (!isOurPublicFile(pdf)) back(here, "Upload the syllabus PDF with the upload button", "error");
  row.syllabus_pdf_url = form.get("remove_pdf") === "on" ? null : pdf || null;
  // ponytail: no publish rules for now (any course can go live); the old checklist is in git history (publish-check.ts) if wanted back

  const { data, error } = id
    ? await sb.from("courses").update(row).eq("id", id).select("id").single()
    : await sb.from("courses").insert(row).select("id").single();
  if (error || !data) back(here, error?.code === "23505" ? "Another course already uses this slug." : error?.message ?? "Could not save", "error");

  const trainerIds = form.getAll("trainers").map(String);
  await sb.from("course_trainers").delete().eq("course_id", data!.id);
  if (trainerIds.length) await sb.from("course_trainers").insert(trainerIds.map((t) => ({ course_id: data!.id, trainer_id: t })));
  revalidatePath("/", "layout");
  back(`${area(form)}/courses/${data!.id}`, (id ? "Course saved." : "Course created.") + (v.slug !== wantedSlug ? ` The address /courses/${wantedSlug} was taken, so it's /courses/${v.slug}.` : ""));
}

export async function setPublished(form: FormData) {
  await requireEditorWrite();
  const sb = await createClient();
  const published = form.get("published") === "true";
  const { error } = await sb.from("courses").update({ published }).eq("id", str(form, "id"));
  if (error) back(safeNext(str(form, "back"), `${area(form)}/courses`), error.message, "error");
  revalidatePath("/", "layout");
  back(safeNext(str(form, "back"), `${area(form)}/courses`), published ? "Course published." : "Course unpublished.");
}

export async function deleteCourse(form: FormData) {
  await requireEditorWrite();
  const sb = await createClient();
  const { error } = await sb.from("courses").delete().eq("id", str(form, "id"));
  if (error) back(`${area(form)}/courses/${str(form, "id")}`, "This course has payments or enrolments, so it cannot be deleted. Unpublish it instead.", "error");
  revalidatePath("/", "layout");
  back(`${area(form)}/courses`, "Course deleted.");
}

export async function addResource(form: FormData) {
  await requireEditorWrite();
  const courseId = str(form, "course_id"), here = `${area(form)}/courses/${courseId}#resources`;
  const bunny = str(form, "bunny_id"), kind = isBunnyId(bunny) ? "video" : str(form, "kind"); // an uploaded video is a video, whatever the type says
  const title = str(form, "title");
  if (!title) back(here, "Resource title is required", "error");
  if (!["link", "video", "file", "note"].includes(kind)) back(here, "Pick a resource type", "error");
  const url = str(form, "url");
  if (!httpUrl.safeParse(url).success) back(here, "Links must start with https://", "error");
  const row: { course_id: string; title: string; kind: string; url: string | null; body: string | null; module: string | null; file_path?: string; bunny_id?: string; sort_order: number } =
    { course_id: courseId, title, kind, url: url || null, body: str(form, "body") || null, module: str(form, "module").slice(0, 120) || null, sort_order: Number(str(form, "sort_order")) || 0 };
  if (kind === "file") {
    const path = str(form, "file_path");
    if (!path || !path.startsWith(`${courseId}/`) || path.includes("..")) back(here, "Upload a file first (wait for “Uploaded”)", "error");
    row.file_path = path;
  }
  if (isBunnyId(bunny)) row.bunny_id = bunny;
  if ((kind === "link" || kind === "video") && !row.url && !row.bunny_id) back(here, kind === "video" ? "Add the video link, or upload the file and wait for “Uploaded”" : "Add the link URL", "error");
  const sb = await createClient();
  const { error } = await sb.from("course_resources").insert(row);
  if (error) back(here, error.message, "error");
  back(here, "Resource added.");
}

// A resource's module and place in the list (students see lessons grouped by module, in this order).
export async function updateResource(form: FormData) {
  await requireEditorWrite();
  const courseId = str(form, "course_id"), here = `${area(form)}/courses/${courseId}#resources`;
  const order = Number(str(form, "sort_order"));
  const { error } = await (await createClient()).from("course_resources").update({ module: str(form, "module").slice(0, 120) || null, sort_order: Number.isInteger(order) ? order : 0, ...(form.has("summary") ? { summary: str(form, "summary").slice(0, 3000) || null } : {}) })
    .eq("id", str(form, "id")).eq("course_id", courseId);
  back(here, error ? error.message : "Saved.", error ? "error" : "ok");
}

export async function deleteResource(form: FormData) {
  await requireEditorWrite();
  const sb = await createClient();
  const { data } = await sb.from("course_resources").delete().eq("id", str(form, "id")).select("file_path, bunny_id").single();
  if (data?.file_path) await sb.storage.from("course-files").remove([data.file_path]);
  await deleteVideo(data?.bunny_id);
  back(`${area(form)}/courses/${str(form, "course_id")}#resources`, "Resource removed.");
}

// Only empty tracks can go: a course must always belong to a track (the database enforces it too).
export async function deleteTrack(form: FormData) {
  await requireEditorWrite();
  const slug = str(form, "slug"), here = `${area(form)}/courses#tracks`;
  if (!/^[a-z0-9-]+$/.test(slug)) back(here, "Unknown track", "error");
  const sb = await createClient();
  const { count } = await sb.from("courses").select("id", { count: "exact", head: true }).eq("track", slug);
  if (count) back(here, `This track still has ${count} course${count === 1 ? "" : "s"}. Move ${count === 1 ? "it" : "them"} to another track first.`, "error");
  const { error } = await sb.from("tracks").delete().eq("slug", slug);
  if (error) back(here, error.code === "23503" ? "This track is still used by a course. Move it to another track first." : error.message, "error");
  revalidatePath("/", "layout");
  back(here, "Track deleted.");
}

export async function saveTrack(form: FormData) {
  await requireEditorWrite();
  const slug = str(form, "slug") || slugify(str(form, "name"));
  if (!/^[a-z0-9-]+$/.test(slug) || !str(form, "name")) back(`${area(form)}/courses`, "Track needs a name", "error");
  if (!httpUrl.safeParse(str(form, "image_url")).success) back(`${area(form)}/courses`, "Image must be an https:// URL", "error");
  const sb = await createClient();
  const { error } = await sb.from("tracks").upsert({ slug, name: str(form, "name"), branch: branchOf(str(form, "branch")), lede: str(form, "lede"), image_url: str(form, "image_url") || null, sort_order: Number(str(form, "sort_order")) || 0 });
  if (error) back(`${area(form)}/courses`, error.message, "error");
  revalidatePath("/", "layout");
  back(`${area(form)}/courses`, "Track saved.");
}

/* ---------------- enquiries ---------------- */
export async function deleteEnquiry(form: FormData) {
  await requireAdminWrite();
  const sb = await createClient();
  await sb.from("enquiries").delete().eq("id", str(form, "id"));
  back("/admin/enquiries", "Enquiry deleted.");
}

/* ---------------- students ---------------- */
export async function enrolStudent(form: FormData) {
  await requireAdminWrite();
  const student = str(form, "student_id"), course = str(form, "course_id"), here = `/admin/students/${student}`;
  if (!course) back(here, "Pick a course", "error");
  const sb = await createClient();
  const batch: string | null = str(form, "batch_id") || null;
  if (batch) {
    const { data: b } = await sb.from("batches").select("course_id").eq("id", batch).maybeSingle();
    if (b?.course_id !== course) back(here, "That batch belongs to a different course", "error");
  }
  const { data: before } = batch ? await sb.from("enrolments").select("batch_id").eq("student_id", student).eq("course_id", course).maybeSingle() : { data: null };
  const error = await enrolIn(sb, student, [{ course_id: course, batch_id: batch }], "manual"); // already enrolled + no batch picked: keeps their batch
  if (error) back(here, error, "error");
  await markLeadsWon(student, course);
  if (batch && before?.batch_id !== batch) await welcomeToBatch([student], batch);
  back(here, "Student enrolled.");
}
// Put enrolments into a batch (or take them out with an empty batch). Only enrolments of the batch's own course move.
export async function allocateBatch(form: FormData) {
  await requireAdminWrite();
  const here = safeNext(str(form, "back")) || "/admin/batches";
  const ids = form.getAll("enrolment_id").map(String).filter((x) => /^[0-9a-f-]{36}$/.test(x));
  const batch = str(form, "batch_id") || null;
  if (!ids.length) back(here, "Tick at least one student", "error");
  const sb = await createClient();
  let q = sb.from("enrolments").update({ batch_id: batch }).in("id", ids);
  if (batch) {
    const { data: b } = await sb.from("batches").select("course_id").eq("id", batch).maybeSingle();
    if (!b) back(here, "Batch not found", "error");
    q = q.eq("course_id", b!.course_id);
  }
  const { data: before } = batch ? await sb.from("enrolments").select("id, batch_id").in("id", ids) : { data: [] };
  const { data, error } = await q.select("id, student_id");
  if (error) back(here, error.message, "error");
  if (batch) await welcomeToBatch((data ?? []).filter((e) => before?.find((x) => x.id === e.id)?.batch_id !== batch).map((e) => e.student_id), batch);
  revalidatePath("/admin", "layout");
  back(here, batch ? `${data?.length ?? 0} student${data?.length === 1 ? "" : "s"} allocated to the batch.` : "Removed from the batch.");
}
export async function setEnrolmentStatus(form: FormData) {
  await requireAdminWrite();
  const status = str(form, "status") === "active" ? "active" : "revoked";
  const sb = await createClient();
  await sb.from("enrolments").update({ status }).eq("id", str(form, "id"));
  back(`/admin/students/${str(form, "student_id")}`, status === "active" ? "Access restored." : "Access removed.");
}
// Course access end date, set by hand (blank = lifetime): to extend a student without a renewal payment, or end it early.
export async function setAccessUntil(form: FormData) {
  await requireAdminWrite();
  const until = str(form, "access_until"), student = str(form, "student_id");
  if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) back(`/admin/students/${student}`, "Pick a valid date.", "error");
  await (await createClient()).from("enrolments").update({ access_until: until || null }).eq("id", str(form, "id"));
  back(`/admin/students/${student}`, until ? `Access now ends on ${until}.` : "Access is now lifetime.");
}
export async function updateStudent(form: FormData) {
  await requireAdminWrite();
  const id = str(form, "id");
  const sb = await createClient();
  await sb.from("profiles").update({ full_name: str(form, "full_name").slice(0, 120), phone: str(form, "phone").slice(0, 20) || null }).eq("id", id);
  back(`/admin/students/${id}`, "Student updated.");
}

/* ---------------- trainers + testimonials ---------------- */
export async function saveTrainer(form: FormData) {
  await requireEditorWrite();
  const id = str(form, "id");
  if (!str(form, "name")) back(`${area(form)}/trainers`, "Name is required", "error");
  for (const k of ["photo_url", "linkedin_url"]) if (!httpUrl.safeParse(str(form, k)).success) back(`${area(form)}/trainers`, "Links must start with https://", "error");
  const row: TablesInsert<"trainers"> = { name: str(form, "name"), title: str(form, "title"), bio: str(form, "bio").slice(0, 2000), photo_url: str(form, "photo_url") || null,
    linkedin_url: str(form, "linkedin_url") || null, published: form.get("published") === "on", sort_order: Number(str(form, "sort_order")) || 0 };
  const sb = await createClient();
  const { error } = id ? await sb.from("trainers").update(row).eq("id", id) : await sb.from("trainers").insert(row);
  if (error) back(`${area(form)}/trainers`, error.message, "error");
  revalidatePath("/", "layout");
  back(`${area(form)}/trainers`, "Trainer saved.");
}
export async function deleteTrainer(form: FormData) {
  await requireEditorWrite();
  const sb = await createClient();
  await sb.from("trainers").delete().eq("id", str(form, "id"));
  revalidatePath("/", "layout");
  back(`${area(form)}/trainers`, "Trainer deleted.");
}
export async function saveTestimonial(form: FormData) {
  await requireEditorWrite();
  const id = str(form, "id");
  if (!str(form, "name") || !str(form, "quote")) back(`${area(form)}/testimonials`, "Name and quote are required", "error");
  const row = { name: str(form, "name"), role: str(form, "role"), quote: str(form, "quote").slice(0, 1000), published: form.get("published") === "on", sort_order: Number(str(form, "sort_order")) || 0 };
  const sb = await createClient();
  if (id && row.published) {
    const { data: cur } = await sb.from("testimonials").select("source, consent").eq("id", id).maybeSingle();
    if (cur?.source === "request" && !cur.consent) back(`${area(form)}/testimonials`, "This student didn't agree to public display, so it can't be published. Ask them to resend the review with consent.", "error");
  }
  const { error } = id ? await sb.from("testimonials").update(row).eq("id", id) : await sb.from("testimonials").insert(row);
  if (error) back(`${area(form)}/testimonials`, error.message, "error");
  revalidatePath("/", "layout");
  back(`${area(form)}/testimonials`, "Testimonial saved.");
}
export async function deleteTestimonial(form: FormData) {
  await requireEditorWrite();
  const sb = await createClient();
  await sb.from("testimonials").delete().eq("id", str(form, "id"));
  revalidatePath("/", "layout");
  back(`${area(form)}/testimonials`, "Testimonial deleted.");
}

/* ---------------- website content ---------------- */
export async function saveContent(form: FormData) {
  const key = str(form, "key");
  if (form.get("base") === "/hr" && HR_CONTENT.includes(key)) await requireHr(); // HR edits the job postings
  else await requireEditorWrite();
  const def = CONTENT_SCHEMA.find((d) => d.key === key);
  if (!def) back(`${area(form)}/content`, "Unknown section", "error");
  const page = str(form, "page");
  const here = /^\/(admin|manager|hr)\/[a-z-]+$/.test(page) ? `${page}#${key}` : `${area(form)}/content#${key}`;
  let value: unknown;
  if (def!.list) {
    const count = Math.min(Number(str(form, "count")) || 0, 200);
    const rows: Record<string, string>[] = [];
    // rows come in the order the editor dragged them into (hidden "order" field), else as numbered
    const seq = str(form, "order").split(",").map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < count);
    const order = [...new Set([...seq, ...Array.from({ length: count }, (_, i) => i)])];
    for (const i of order) {
      if (form.get(`${i}.__delete`) === "on") continue;
      const row = Object.fromEntries(def!.fields.map((f) => [f.name, f.type === "image" ? (str(form, `${i}.${f.name}__url`) || str(form, `${i}.${f.name}`)) : str(form, `${i}.${f.name}`)]));
      if (Object.values(row).some(Boolean)) rows.push(row);
    }
    value = rows;
  } else {
    value = Object.fromEntries(def!.fields.map((f) => [f.name, f.type === "image" ? (str(form, `${f.name}__url`) || str(form, f.name)) : str(form, f.name)]));
  }
  if (key === "announcement") {
    const a = value as Record<string, string>;
    if (a.ends_at && !/^\d{4}-\d{2}-\d{2}$/.test(a.ends_at)) back(here, "Show until needs a date like 2027-01-31.", "error");
    if (a.link && !/^\/(?!\/)|^https:\/\//.test(a.link)) back(here, "The link must be a page of this website (starting with /) or a full https:// address.", "error");
  }
  for (const f of def!.fields) if (f.type === "url" || f.type === "image") {
    const vals = Array.isArray(value) ? value.map((r) => (r as Record<string, string>)[f.name]) : [(value as Record<string, string>)[f.name]];
    if (vals.some((u) => !httpUrl.safeParse(u ?? "").success)) back(here, `${f.label} must start with https://`, "error");
  }
  const sb = await createClient();
  const { error } = await sb.from("site_content").upsert({ key, value: value as never });
  if (error) back(here, error.message, "error");
  revalidatePath("/", "layout");
  back(here, `${def!.label} saved.`);
}

/* ---------------- batches ---------------- */
export async function saveBatch(form: FormData) {
  await requireEditorWrite();
  const courseId = str(form, "course_id"), id = str(form, "id");
  const here = form.get("return") === "batches" ? `${area(form)}/batches` : `${area(form)}/courses/${courseId}#batches`;
  if (!/^[0-9a-f-]{36}$/.test(courseId)) back(here, "Pick a course", "error");
  const parsed = z.object({
    name: z.string().min(2, "Batch name is required").max(80),
    starts_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a start date"),
    schedule: z.string().max(120),
    seats: z.union([z.literal("").transform(() => null), z.coerce.number().int().min(1, "Seats must be at least 1").max(10000)]),
  }).safeParse({ name: str(form, "name"), starts_on: str(form, "starts_on"), schedule: str(form, "schedule"), seats: str(form, "seats") });
  if (!parsed.success) back(here, parsed.error!.issues[0].message, "error");
  const ends = str(form, "ends_on"), trainer = str(form, "trainer_id");
  if (ends && (!/^\d{4}-\d{2}-\d{2}$/.test(ends) || ends < parsed.data!.starts_on)) back(here, "The end date must be after the start date", "error");
  const row = { ...parsed.data!, course_id: courseId, published: form.get("published") === "on",
    ...(form.has("ends_on") ? { ends_on: ends || null } : {}), ...(form.has("trainer_id") ? { trainer_id: /^[0-9a-f-]{36}$/.test(trainer) ? trainer : null } : {}) };
  const sb = await createClient();
  const { error } = id ? await sb.from("batches").update(row).eq("id", id) : await sb.from("batches").insert(row);
  if (error) back(here, error.message, "error");
  revalidatePath("/", "layout");
  const told = !id && row.published ? await notifyWaitlist(courseId, row.name, row.starts_on) : 0;
  back(here, id ? "Batch saved." : `Batch added.${told ? ` ${told} waitlisted lead${told === 1 ? "" : "s"} told about it.` : ""}`);
}
export async function deleteBatch(form: FormData) {
  await requireEditorWrite();
  const sb = await createClient();
  await sb.from("batches").delete().eq("id", str(form, "id"));
  revalidatePath("/", "layout");
  back(form.get("return") === "batches" ? `${area(form)}/batches` : `${area(form)}/courses/${str(form, "course_id")}#batches`, "Batch deleted.");
}

/* ---------------- coupons / referral codes ---------------- */
export async function saveCoupon(form: FormData) {
  await requireAdminWrite();
  const id = str(form, "id");
  const parsed = z.object({
    code: z.string().transform((c) => c.toUpperCase().replace(/\s+/g, "")).pipe(z.string().regex(/^[A-Z0-9_-]{3,30}$/, "Code: 3 to 30 letters, numbers, - or _")),
    kind: z.enum(["percent", "amount"]),
    value: z.coerce.number().int().min(1, "Discount must be at least 1"),
    description: z.string().max(120),
    referrer: z.string().max(120).transform((r) => r || null),
    course_id: z.union([z.literal("").transform(() => null), z.uuid()]),
    max_uses: z.union([z.literal("").transform(() => null), z.coerce.number().int().min(1)]),
    expires_at: z.union([z.literal("").transform(() => null), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((d) => `${d}T23:59:59+05:30`)]),
  }).refine((v) => v.kind !== "percent" || v.value <= 100, "Percent can't be more than 100")
    .safeParse(Object.fromEntries(["code", "kind", "value", "description", "referrer", "course_id", "max_uses", "expires_at"].map((k) => [k, str(form, k)])));
  if (!parsed.success) back("/admin/coupons", parsed.error!.issues[0].message, "error");
  const row = { ...parsed.data!, active: form.get("active") === "on" };
  const sb = await createClient();
  const { error } = id ? await sb.from("coupons").update(row).eq("id", id) : await sb.from("coupons").insert(row);
  if (error) back("/admin/coupons", error.code === "23505" ? "That code already exists." : error.message, "error");
  back("/admin/coupons", `Code ${row.code} saved.`);
}
export async function deleteCoupon(form: FormData) {
  await requireAdminWrite();
  const sb = await createClient();
  const { count } = await sb.from("payments").select("id", { count: "exact", head: true }).eq("coupon_id", str(form, "id"));
  if (count) {
    await sb.from("coupons").update({ active: false }).eq("id", str(form, "id"));
    back("/admin/coupons", "This code has been used, so it was switched off instead of deleted (keeps your sales history).");
  }
  await sb.from("coupons").delete().eq("id", str(form, "id"));
  back("/admin/coupons", "Code deleted.");
}

/* ---------------- team (managers, counsellors) ---------------- */
const TEAM_ROLES = { manager: "a content manager. They'll land in /manager", counsellor: "a salesperson. They'll land in /sales", trainer: "a trainer. Pick them on their batches; they'll land in /trainer", hr: "on the HR team. They'll land in /hr", accounts: "on the Accounts team. They'll land in /accounts", placement: "on the Placements team. They'll land in /placement-cell", operations: "on the Operations team. They'll land in /operations" } as const;
export async function addManager(form: FormData) {
  const { user } = await requireAdminWrite();
  const email = str(form, "email").toLowerCase(), r = str(form, "role"), role = r === "counsellor" || r === "trainer" || r === "hr" || r === "accounts" || r === "placement" || r === "operations" ? r : "manager";
  if (!z.email().safeParse(email).success) back("/admin/team", "Enter the email they registered with", "error");
  const sb = await createClient();
  const { data: p } = await sb.from("profiles").select("id, role, extra_roles").ilike("email", email).maybeSingle();
  if (!p) { // no account yet: make one and email them how to sign in
    const made = await teamAccountFor(email, str(form, "full_name").slice(0, 120), role as GivableRole);
    if ("error" in made) back("/admin/team", made.error!, "error");
    back("/admin/team", `Account made: ${email} is now ${TEAM_ROLES[role]}. They've been emailed how to sign in.`);
  }
  if (p!.id === user.id || p!.role === "admin") back("/admin/team", "That account is an admin already.", "error");
  const { error } = await sb.from("profiles").update({ role, extra_roles: p!.extra_roles.filter((r) => r !== role) }).eq("id", p!.id); // the new main role is no longer an extra
  if (error) back("/admin/team", error.message, "error");
  back("/admin/team", `${email} is now ${TEAM_ROLES[role]} when they sign in.`);
}
export async function removeManager(form: FormData) {
  await requireAdminWrite();
  const sb = await createClient();
  const { data } = await sb.from("profiles").update({ role: "student", extra_roles: [] }).eq("id", str(form, "id")).in("role", ["manager", "counsellor", "trainer", "hr", "accounts", "placement", "operations"]).select("email").maybeSingle();
  back("/admin/team", data ? `${data.email} is no longer on the team (their leads stay assigned; reassign them from Leads).` : "Nothing changed.");
}

// Extra areas on top of someone's main role (Admin → Team → their page → Access). Sales and admin stay main roles only.
// A student asked to delete their account (or the admin acts on an emailed request): erase_student deletes everything
// about them except payment, instalment and cash records, which stay under "Deleted student"; then their files go, and
// their sign-in is closed (new email, no name, banned). They get a last email to the address they had.
export async function eraseStudent(form: FormData) {
  const { profile: me } = await requireAdminWrite();
  const id = str(form, "id"), here = `/admin/students/${id}`;
  if (!/^[0-9a-f-]{36}$/.test(id)) redirect("/admin/students");
  const db = createAdminClient();
  const { data: s } = await db.from("profiles").select("full_name, email, role, erased_at").eq("id", id).maybeSingle();
  if (!s || s.role !== "student" || s.erased_at) return back(here, "Only a student's data can be deleted, once.", "error");
  const { data: files, error } = await db.rpc("erase_student", { sid: id, by: me.id });
  if (error) return back(here, `Nothing was deleted: ${error.message}`, "error");
  for (const b of new Set((files ?? []).map((f) => f.bucket))) {
    const paths = (files ?? []).filter((f) => f.bucket === b).map((f) => f.path);
    for (let i = 0; i < paths.length; i += 100) await db.storage.from(b).remove(paths.slice(i, i + 100));
  }
  const { data: { user } } = await db.auth.admin.getUserById(id);
  const { error: closed } = await db.auth.admin.updateUserById(id, {
    email: `deleted-${id}@deleted.invalid`, email_confirm: true, password: randomBytes(32).toString("hex"), ban_duration: "876000h",
    user_metadata: Object.fromEntries(Object.keys(user?.user_metadata ?? {}).map((k) => [k, null])), // null removes the key
  });
  if (s.email) await sendEmail(s.email, "Your Arka Infotech account has been deleted", [`Hi ${s.full_name || "there"},`,
    "As you asked, we've deleted your account: your profile, courses and progress, documents, questions and messages are gone, and you can no longer sign in.",
    "We keep a record of your payments without your details, as tax law requires. You're always welcome back with a new account."]);
  revalidatePath("/admin/students");
  back(here, closed ? `Their data is deleted, but closing their sign-in failed (${closed.message}). Ask a developer to ban the account in Supabase.` : "Their data is deleted and their sign-in closed. Their payments stay, under Deleted student.", closed ? "error" : "ok");
}
export async function declineDeletion(form: FormData) {
  await requireAdminWrite();
  const id = str(form, "id"), note = str(form, "note").slice(0, 1000), here = `/admin/students/${id}#delete-request`;
  if (!/^[0-9a-f-]{36}$/.test(id)) redirect("/admin/students");
  if (note.length < 5) return back(here, "Write a short note for the student saying why (they'll get it by email).", "error");
  const db = createAdminClient();
  const { data: s } = await db.from("profiles").update({ delete_requested_at: null, delete_reason: null }).eq("id", id).eq("role", "student").select("full_name, email").maybeSingle();
  if (s?.email) await sendEmail(s.email, "About your request to delete your account", [`Hi ${s.full_name || "there"},`, note, "Reply to this email if you have any questions."]);
  revalidatePath(`/admin/students/${id}`);
  back(here, "Request declined. The student has been emailed your note.");
}

// Lost phone: remove their authenticator. Their next sign-in asks them to set up a new one (and the database lets
// them back in at the password level until they do).
export async function resetTwoStep(form: FormData) {
  const { profile: me } = await requireAdminWrite();
  const id = str(form, "id"), here = `/admin/team/${id}?s=two-step#two-step`;
  if (!/^[0-9a-f-]{36}$/.test(id)) redirect("/admin/team");
  const db = createAdminClient();
  const { data } = await db.auth.admin.mfa.listFactors({ userId: id });
  for (const f of data?.factors ?? []) {
    const { error } = await db.auth.admin.mfa.deleteFactor({ userId: id, id: f.id });
    if (error) back(here, `Couldn't reset it: ${error.message}`, "error");
  }
  const { data: who } = await db.from("profiles").select("full_name, email").eq("id", id).maybeSingle();
  if (who?.email && id !== me.id) await sendEmail(who.email, "Your two-step sign-in was reset", [`Hi ${who.full_name || "there"},`,
    `${me.full_name || "An admin"} reset your two-step sign-in. Next time you sign in, you'll set it up again with your phone.`, "If you didn't ask for this, tell an admin straight away."]);
  revalidatePath(`/admin/team/${id}`);
  back(here, "Two-step sign-in reset. They'll set it up again at their next sign-in.");
}

export async function saveAccess(form: FormData) {
  await requireAdminWrite();
  const id = str(form, "id"), here = `/admin/team/${id}?s=access#access`;
  if (!/^[0-9a-f-]{36}$/.test(id)) redirect("/admin/team");
  const sb = await createClient();
  const { data: p } = await sb.from("profiles").select("id, role, extra_roles, email").eq("id", id).maybeSingle();
  if (!p || p.role === "student" || p.role === "admin") back(here, "Only team members (not admins) get extra areas.", "error");
  const extras = [...new Set(form.getAll("extra").map(String))].filter((r) => isExtraRole(r) && r !== p!.role) as ExtraRole[];
  const { error } = await sb.from("profiles").update({ extra_roles: extras }).eq("id", id);
  if (error) back(here, error.message, "error");
  const added = extras.filter((r) => !p!.extra_roles.includes(r)), names = (rs: ExtraRole[]) => rs.map((r) => EXTRA_ROLES[r].name).join(", ");
  if (added.length) await tell(p!, `You can now open ${names(added)}`, [`An admin gave you ${names(added)} on top of your own work.`, "Switch between your areas from the menu (Your areas)."],
    { label: `Open ${EXTRA_ROLES[added[0]].name}`, url: `${siteUrl()}${homeFor(added[0])}` });
  revalidatePath(`/admin/team/${id}`);
  back(here, extras.length ? `Saved: ${names(extras)} on top of their main role.` : "Saved: only their main role.");
}

// What a team member sees: an admin can narrow each of their areas to some pages (none ticked = the whole area).
// Kept in their sign-in record (app_metadata, which only the server can write), so the menus and every page request
// read it without a database call. Their home, My Work and My HR always stay.
export async function saveSections(form: FormData) {
  await requireAdminWrite();
  const id = str(form, "id"), here = `/admin/team/${id}?s=sections#sections`;
  if (!/^[0-9a-f-]{36}$/.test(id)) redirect("/admin/team");
  const { data: p } = await (await createClient()).from("profiles").select("role, extra_roles").eq("id", id).maybeSingle();
  if (!p || p.role === "student" || p.role === "admin") back(here, "Only team members (not admins) can be narrowed to some pages.", "error");
  const allowed = new Set(areasOf(p!).flatMap((a) => sectionChoices(a as Area).flatMap((g) => g.items.map(([href]) => href))));
  const picks = [...new Set(form.getAll("section").map(String))].filter((h) => allowed.has(h));
  const auth = createAdminClient().auth.admin;
  const { data: u } = await auth.getUserById(id);
  if (!u.user) back(here, "Couldn't find their sign-in.", "error");
  const { error } = await auth.updateUserById(id, { app_metadata: { ...u.user!.app_metadata, sections: picks } });
  if (error) back(here, error.message, "error");
  revalidatePath(`/admin/team/${id}`);
  back(here, picks.length ? `Saved: they see only the ${picks.length} ticked page${picks.length === 1 ? "" : "s"}, plus their home, My Work and My HR.` : "Saved: they see everything in their areas.");
}

// Report builder: saved reports are a name and the builder's address query (admin_settings key "saved_reports").
async function savedReports() {
  const { data } = await createAdminClient().from("admin_settings").select("value").eq("key", "saved_reports").maybeSingle();
  return (Array.isArray(data?.value) ? data.value : []) as { name: string; q: string }[];
}
const BUILDER = "/admin/reports?tab=builder";
export async function saveReport(form: FormData) {
  await requireAdminWrite();
  const name = str(form, "name").slice(0, 60), q = specQuery(readSpec(fromQuery(new URLSearchParams(str(form, "q")))));
  if (!name) back(BUILDER, "Give the report a name.", "error");
  const list = (await savedReports()).filter((r) => r.name.toLowerCase() !== name.toLowerCase());
  if (list.length >= 50) back(`${BUILDER}&${q}`, "Up to 50 saved reports: delete one first.", "error");
  const { error } = await createAdminClient().from("admin_settings").upsert({ key: "saved_reports", value: [...list, { name, q }] });
  if (error) back(`${BUILDER}&${q}`, error.message, "error");
  back(`${BUILDER}&${q}`, `Saved as “${name}”.`);
}
export async function deleteReport(form: FormData) {
  await requireAdminWrite();
  const name = str(form, "name"), list = await savedReports();
  await createAdminClient().from("admin_settings").upsert({ key: "saved_reports", value: list.filter((r) => r.name !== name) });
  back(BUILDER, `Deleted “${name}”.`);
}

/* ---------------- organisation: employee details, departments ---------------- */
const STAFF = STAFF_ROLES;
const isUuid = (v: string) => /^[0-9a-f-]{36}$/.test(v);

// Employee ID, department, designation, joining date, type, status and (not for sales or admins) who they report to.
// Sales reporting lines are set in the Sales hierarchy, which also checks levels.
export async function saveEmployee(form: FormData) {
  const { isAdmin } = await requireHr();
  const id = str(form, "id"), base = isAdmin && str(form, "base") === "/admin/team" ? "/admin/team" : "/hr/employees", here = `${base}/${id}`;
  if (!isUuid(id)) redirect(base);
  const sb = await createClient();
  const { data: staff } = await sb.from("profiles").select("id, role, reports_to").in("role", [...STAFF]);
  const me = (staff ?? []).find((s) => s.id === id);
  if (!me) back(base, "That person isn't on the team.", "error");
  const code = str(form, "employee_code"), dept = str(form, "department_id"), joined = str(form, "joined_on");
  const type = str(form, "employment_type"), status = str(form, "employment_status");
  if (!/^[A-Za-z0-9-]{1,20}$/.test(code)) back(here, "Employee ID: up to 20 letters, digits or dashes.", "error");
  if (dept && !isUuid(dept)) back(here, "Pick a department.", "error");
  if (joined && !/^\d{4}-\d{2}-\d{2}$/.test(joined)) back(here, "Pick a joining date.", "error");
  if (!(type in EMPLOYMENT_TYPES) || !(status in EMPLOYMENT_STATUS)) back(here, "Pick an employment type and status.", "error");
  const personal = personalDetails(form);
  if (personal.error) back(here, personal.error, "error");
  const row: TablesUpdate<"profiles"> = {
    employee_code: code, department_id: dept || null, designation: str(form, "designation").slice(0, 80) || null, joined_on: joined || null, employment_type: type, employment_status: status,
    work_location: str(form, "work_location").slice(0, 80) || null, ...personal.row,
  };
  if (isAdmin && me!.role !== "counsellor" && me!.role !== "admin") { // reporting lines: admins only
    const boss = str(form, "reports_to");
    if (boss) {
      // not themselves, and not someone who already reports to them (directly or further down)
      const under = new Set([id]);
      for (let grew = true; grew;) { grew = false; for (const s of staff ?? []) if (s.reports_to && under.has(s.reports_to) && !under.has(s.id)) { under.add(s.id); grew = true; } }
      if (!(staff ?? []).some((s) => s.id === boss && s.role !== "admin") || under.has(boss)) back(here, "They can't report to themselves or to someone who works under them.", "error");
    }
    row.reports_to = boss || null;
  }
  const { error } = await sb.from("profiles").update(row).eq("id", id);
  if (error) back(here, error.code === "23505" ? `Employee ID ${code} is already taken.` : error.message, "error");
  revalidatePath("/admin/team"); revalidatePath("/admin/org"); revalidatePath("/hr/employees");
  back(here, "Saved.");
}

// Org chart → Move: who someone reports to, nothing else (admins only); blank = Admin. Not to themselves or to someone
// who works under them; salespeople follow the Sales hierarchy rules (someone in Sales at a higher level; a Sales Manager
// reports to Admin). Their own team moves with them.
export async function moveInOrg(form: FormData) {
  await requireAdminWrite();
  const id = str(form, "id"), boss = str(form, "reports_to"), here = `/admin/org?moved=${id}`;
  if (!isUuid(id) || (boss && !isUuid(boss))) redirect("/admin/org");
  const sb = await createClient(); // the admin's own client (RLS lets admins edit profiles), so Reporting changes shows who did it
  const { data: staff } = await sb.from("profiles").select("id, full_name, email, role, reports_to, sales_level").in("role", [...STAFF]);
  const all = staff ?? [], me = all.find((s) => s.id === id), to = boss ? all.find((s) => s.id === boss) : undefined;
  const name = (p?: { full_name: string | null; email: string | null }) => (p ? p.full_name || p.email || "-" : "Admin");
  if (!me || me.role === "admin") back("/admin/org", "Admins sit at the top of the chart.", "error");
  if (boss && (!to || to.role === "admin")) back(here, "Pick who they report to.", "error");
  const under = new Set([id]);
  for (let grew = true; grew;) { grew = false; for (const s of all) if (s.reports_to && under.has(s.reports_to) && !under.has(s.id)) { under.add(s.id); grew = true; } }
  if (boss && under.has(boss)) back(here, boss === id ? "They can't report to themselves." : `${name(to)} works under ${name(me)}, so ${name(me)} can't report to them.`, "error");
  if (me!.role === "counsellor") {
    const level = levelOf(me!.sales_level);
    if (level === "sm" && boss) back(here, "A Sales Manager reports to Admin.", "error");
    if (to && (to.role !== "counsellor" || rank(to.sales_level) <= rank(level))) back(here, `A ${LEVELS[level]} reports to someone in Sales at a higher level.`, "error");
  }
  if ((me!.reports_to ?? "") === boss) back(here, `${name(me)} already reports to ${name(to)}.`);
  const { error } = await sb.from("profiles").update({ reports_to: boss || null }).eq("id", id);
  if (error) back(here, error.message, "error");
  revalidatePath("/admin/org"); revalidatePath("/admin/team"); revalidatePath("/admin/sales"); revalidatePath("/hr/employees");
  back(here, `${name(me)} now reports to ${name(to)}.`);
}

export async function saveDepartment(form: FormData) {
  await requireAdminWrite();
  const id = str(form, "id"), name = str(form, "name").slice(0, 60), head = str(form, "head_id");
  if (!name) back("/admin/team#departments", "Give the department a name.", "error");
  if ((id && !isUuid(id)) || (head && !isUuid(head))) back("/admin/team#departments", "Something went wrong. Reload and try again.", "error");
  const sb = await createClient();
  const { error } = id
    ? await sb.from("departments").update({ name, head_id: head || null }).eq("id", id)
    : await sb.from("departments").insert({ name, head_id: head || null, sort_order: 100 });
  if (error) back("/admin/team#departments", error.code === "23505" ? `There's already a department called ${name}.` : error.message, "error");
  revalidatePath("/admin/team"); revalidatePath("/admin/org");
  back("/admin/team#departments", id ? `${name} saved.` : `${name} added.`);
}

export async function deleteDepartment(form: FormData) {
  await requireAdminWrite();
  const sb = await createClient();
  const { data } = await sb.from("departments").delete().eq("id", str(form, "id")).select("name").maybeSingle();
  revalidatePath("/admin/team"); revalidatePath("/admin/org");
  back("/admin/team#departments", data ? `${data.name} deleted. Its people now have no department.` : "Nothing changed.");
}

// Auto-assign settings for new leads (stored in site_content so no extra table is needed).
export async function saveAssignment(form: FormData) {
  await requireAdminWrite();
  const mode = ["off", "balanced", "by_course"].includes(str(form, "mode")) ? str(form, "mode") : "off";
  const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
  const members = form.getAll("members").map(String).filter(isId).slice(0, 50);
  const courses = Object.fromEntries([...form.entries()].filter(([k, v]) => k.startsWith("course:") && isId(String(v)) && members.includes(String(v))).map(([k, v]) => [k.slice(7), String(v)]).filter(([k]) => isId(k)));
  if (mode !== "off" && !members.length) back("/admin/team#assign", "Tick at least one person to receive leads.", "error");
  const { error } = await (await createClient()).from("admin_settings").upsert({ key: "lead_assignment", value: { mode, members, courses } });
  if (error) back("/admin/team#assign", error.message, "error");
  back("/admin/team#assign", mode === "off" ? "Auto-assign is off." : "Auto-assign saved. New leads will be assigned automatically.");
}

// Vacant positions and the Careers page (site_content "jobs") are matched by title: posting adds a job with that title,
// and filling or removing the last vacancy of a title takes its job down.
const sameTitle = (a?: string, b?: string) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
async function careerJobs(sb: Awaited<ReturnType<typeof createClient>>) {
  const { data } = await sb.from("site_content").select("value").eq("key", "jobs").maybeSingle();
  return (Array.isArray(data?.value) ? data.value : []) as Record<string, string>[];
}
async function postJob(sb: Awaited<ReturnType<typeof createClient>>, title: string, note: string | null) {
  const jobs = await careerJobs(sb);
  if (jobs.some((j) => sameTitle(j.title, title))) return false;
  const { error } = await sb.from("site_content").upsert({ key: "jobs", value: [...jobs, { title, type: "Full-time", location: "", experience: "", summary: note ?? "", details: "" }] as never });
  if (!error) revalidatePath("/", "layout");
  return !error;
}

// Org chart: a vacant position, shown under the person it will report to (or in its department).
export async function addVacancy(form: FormData) {
  await requireAdminWrite();
  const title = str(form, "title").slice(0, 80), dept = str(form, "department_id"), to = str(form, "reports_to"), level = str(form, "sales_level"), note = str(form, "note").slice(0, 300) || null;
  if (!title) back("/admin/org#vacancies", "Give the position a title, e.g. BDA.", "error");
  if ((dept && !isUuid(dept)) || (to && !isUuid(to)) || (level && !["bda", "tl", "stl", "sm"].includes(level))) back("/admin/org#vacancies", "Something went wrong. Reload and try again.", "error");
  const sb = await createClient();
  const { error } = await sb.from("vacancies").insert({ title, department_id: dept || null, reports_to: to || null, sales_level: level || null, note });
  if (error) back("/admin/org#vacancies", error.message, "error");
  const posted = str(form, "post") ? await postJob(sb, title, note) : false;
  revalidatePath("/admin/org"); revalidatePath("/sales/org");
  back("/admin/org#vacancies", `Vacant position added: ${title}.${posted ? " It's on the Careers page; add details under Job postings." : ""}`);
}

export async function postVacancy(form: FormData) {
  await requireAdminWrite();
  const id = str(form, "id"), sb = await createClient();
  const { data: v } = isUuid(id) ? await sb.from("vacancies").select("title, note").eq("id", id).maybeSingle() : { data: null };
  if (!v) back("/admin/org#vacancies", "That position is gone. Reload the page.", "error");
  if (!(await postJob(sb, v!.title, v!.note))) back("/admin/org#vacancies", "It's already on the Careers page.", "error");
  revalidatePath("/admin/org");
  back("/admin/org#vacancies", `${v!.title} is on the Careers page. Add the location, experience and details under Job postings.`);
}

export async function removeVacancy(form: FormData) {
  await requireAdminWrite();
  const id = str(form, "id"), sb = await createClient();
  const { data: v } = isUuid(id) ? await sb.from("vacancies").delete().eq("id", id).select("title").maybeSingle() : { data: null };
  // the last open position with this title: take its Careers posting down too
  let down = false;
  if (v) {
    const { data: rest } = await sb.from("vacancies").select("title");
    const jobs = await careerJobs(sb);
    if (!(rest ?? []).some((r) => sameTitle(r.title, v.title)) && jobs.some((j) => sameTitle(j.title, v.title))) {
      down = !(await sb.from("site_content").upsert({ key: "jobs", value: jobs.filter((j) => !sameTitle(j.title, v.title)) as never })).error;
      if (down) revalidatePath("/", "layout");
    }
  }
  revalidatePath("/admin/org"); revalidatePath("/sales/org");
  back("/admin/org#vacancies", `${str(form, "filled") ? "Marked as filled." : "Vacant position removed."}${down ? " Its job was taken off the Careers page." : ""}`);
}

// Publishing approval for courses and blog posts: a content manager sends a draft for approval,
// an admin approves it (it goes live) or sends it back with a note. The database lets only admins publish.
const REVIEW = { course: { table: "courses", path: "courses", what: "course", site: "courses" }, post: { table: "posts", path: "blog", what: "blog post", site: "blog" } } as const;
const reviewOf = (form: FormData) => { const kind = form.get("kind") === "post" ? "post" : "course"; return { kind, ...REVIEW[kind], id: str(form, "id") }; };

export async function askToPublish(form: FormData) {
  const { profile } = await requireEditorWrite();
  const r = reviewOf(form), here = `${area(form)}/${r.path}/${r.id}`, withdraw = form.get("withdraw") === "1";
  const sb = await createClient();
  const { data: row } = await sb.from(r.table as "courses").select("title, published, review_at").eq("id", r.id).maybeSingle();
  if (!row) back(`${area(form)}/${r.path}`, "Not found.", "error");
  if (row!.published) back(here, "It's already published.", "error");
  const { error } = await sb.from(r.table as "courses").update(withdraw ? { review_at: null, review_by: null } : { review_at: new Date().toISOString(), review_by: profile.id, review_note: null }).eq("id", r.id);
  if (error) back(here, error.message, "error");
  if (!withdraw && !row!.review_at) {
    const { data: admins } = await createAdminClient().from("profiles").select("id, email").eq("role", "admin").eq("is_demo", false);
    await tell(admins ?? [], `${profile.full_name || "The content manager"} asked to publish “${row!.title}”`,
      [`A ${r.what} is waiting for your approval. Read it, then approve it to put it on the website, or send it back saying what to change.`], { label: "Review it", url: `${siteUrl()}/admin/${r.path}/${r.id}` });
  }
  revalidatePath(here);
  back(here, withdraw ? "Taken out of the approval queue." : "Sent to the admins for approval.");
}

export async function decidePublish(form: FormData) {
  await requireAdminWrite();
  const r = reviewOf(form), here = `/admin/${r.path}/${r.id}`, approve = form.get("decision") === "approve", note = str(form, "note").slice(0, 500);
  if (!approve && !note) back(here, "Say what to change, so they know what to fix.", "error");
  const sb = await createClient();
  const { data: row } = await sb.from(r.table as "courses").select("title, slug, review_by").eq("id", r.id).maybeSingle();
  if (!row) back(`/admin/${r.path}`, "Not found.", "error");
  const upd = approve ? { published: true } : { review_at: null, review_note: note };
  const { error } = r.kind === "post"
    ? await sb.from("posts").update(approve ? { ...upd, published_at: (await sb.from("posts").select("published_at").eq("id", r.id).maybeSingle()).data?.published_at ?? new Date().toISOString() } : upd).eq("id", r.id)
    : await sb.from("courses").update(upd).eq("id", r.id);
  if (error) back(here, error.message, "error");
  const { data: who } = row!.review_by ? await createAdminClient().from("profiles").select("id, email, role").eq("id", row!.review_by).maybeSingle() : { data: null };
  if (who) await tell(who, approve ? `“${row!.title}” is live` : `“${row!.title}” was sent back`,
    approve ? [`An admin approved your ${r.what}. It's on the website now.`] : [`An admin sent your ${r.what} back: ${note}`, "Make the changes, then send it for approval again."],
    approve ? { label: "View it", url: `${siteUrl()}/${r.site}/${row!.slug}` } : { label: "Open it", url: `${siteUrl()}${who.role === "admin" ? "/admin" : "/manager"}/${r.path}/${r.id}` });
  revalidatePath(approve ? "/" : here, approve ? "layout" : undefined);
  back(here, approve ? "Approved. It's live on the website." : "Sent back with your note.");
}

// Admin → Rules: switch each daily automatic rule on or off and set its number; approval limits in rupees (blank or 0 = no limit).
export async function saveAutomation(form: FormData) {
  await requireAdminWrite();
  const value = Object.fromEntries(Object.entries(AUTOMATION).map(([k, r]) => [k, { on: form.get(`${k}_on`) === "on", ...(r.n ? { n: Number(str(form, `${k}_n`)) } : {}) }]));
  for (const [k, r] of Object.entries(AUTOMATION)) {
    const n = (value[k] as { n?: number }).n;
    if (r.n && !(Number.isInteger(n) && n! >= r.n.min && n! <= r.n.max)) back("/admin/rules", `${r.label}: ${r.n.label} must be ${r.n.min} to ${r.n.max}.`, "error");
  }
  const { error } = await createAdminClient().from("admin_settings").upsert({ key: "automation", value });
  if (error) back("/admin/rules", error.message, "error");
  revalidatePath("/admin/rules");
  back("/admin/rules", "Automatic rules saved. The next morning run follows them.");
}
export async function saveLimits(form: FormData) {
  await requireAdminWrite();
  const value: Record<string, number> = {};
  for (const [k, l] of Object.entries(LIMITS)) {
    const raw = str(form, k).replace(/[₹,\s]/g, ""), n = raw ? Number(raw) : 0;
    if (!(n >= 0 && n <= 1e9)) back("/admin/rules#limits", `${l.label}: enter an amount in rupees, or leave it empty for no limit.`, "error");
    value[k] = Math.round(n * 100);
  }
  const { error } = await createAdminClient().from("admin_settings").upsert({ key: "approvals", value });
  if (error) back("/admin/rules#limits", error.message, "error");
  for (const p of ["/admin/rules", "/operations/purchases", "/accounts/expenses", "/accounts/refunds"]) revalidatePath(p);
  back("/admin/rules#limits", "Approval limits saved.");
}

// A student's batch change request: approve (moves the enrolment, like Allocate, and sends the usual welcome) or decline
// with a note. The student gets a bell and an email either way.
export async function decideBatchRequest(form: FormData) {
  const { profile } = await requireAdminWrite();
  const id = str(form, "id"), approve = str(form, "decision") === "approve", note = str(form, "note").slice(0, 500) || null;
  const here = "/admin/batches#requests", db = createAdminClient();
  const { data: r } = /^[0-9a-f-]{36}$/.test(id) ? await db.from("batch_requests").select("id, enrolment_id, student_id, to_batch, status, batches!batch_requests_to_batch_fkey(name, course_id, courses(title, slug)), profiles!batch_requests_student_id_fkey(email)").eq("id", id).maybeSingle() : { data: null };
  if (!r || r.status !== "pending") return back(here, "That request was already decided.", "error");
  if (!approve && !note) return back(here, "Say why it's declined: the student sees it.", "error");
  if (approve) {
    // the batch may have filled up since the student asked
    const [{ data: b }, { data: taken }] = await Promise.all([db.from("batches").select("seats").eq("id", r.to_batch).maybeSingle(), db.rpc("seats_taken", { b: r.to_batch })]);
    if (b?.seats && (taken ?? 0) >= b.seats) return back(here, `${r.batches!.name} is full now (${taken} of ${b.seats} seats). Add seats to it under Batches first, or decline with a note.`, "error");
    const { data: moved } = await db.from("enrolments").update({ batch_id: r.to_batch }).eq("id", r.enrolment_id).eq("status", "active").eq("course_id", r.batches!.course_id).select("id");
    if (!moved?.length) return back(here, "The enrolment is no longer active, so it can't be moved.", "error");
    await welcomeToBatch([r.student_id], r.to_batch);
  }
  await db.from("batch_requests").update({ status: approve ? "approved" : "declined", note, decided_by: profile.id, decided_at: new Date().toISOString() }).eq("id", id);
  const c = r.batches!.courses;
  await tell({ id: r.student_id, email: r.profiles?.email ?? null }, approve ? `You're moving to ${r.batches!.name}` : "About your batch change request",
    approve ? [`Your batch change for ${c?.title} is approved: you're now in ${r.batches!.name}.`, ...(note ? [note] : [])] : [`We couldn't move you to ${r.batches!.name} (${c?.title}).`, note!],
    { label: "Open your course", url: `${siteUrl()}/portal/courses/${c?.slug ?? ""}` });
  revalidatePath("/admin", "layout");
  back(here, approve ? "Approved: the student is in the new batch." : "Declined: the student has been told.");
}
