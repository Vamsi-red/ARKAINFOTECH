"use server";
import { meetingWhen } from "@/lib/work";
import { uniqueSlug } from "@/lib/slug";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "@/lib/zod-friendly";
import { requireEditorWrite } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const area = (f: FormData) => (f.get("base") === "/manager" ? "/manager" : "/admin");
const back = (target: string, msg: string, kind: "ok" | "error" = "ok"): never =>
  redirect(`${target}${target.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);
const slugify = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
const httpUrl = z.union([z.literal(""), z.url({ protocol: /^https?$/ })]);

const schema = z.object({
  title: z.string().min(3, "Title is required").max(200),
  slug: z.string().regex(/^[a-z0-9-]+$/, "Slug can only use a-z, 0-9 and -").max(80),
  excerpt: z.string().max(400, "Summary is too long (max 400 characters)"),
  body: z.string().max(100_000),
  cover_url: httpUrl.transform((u) => u || null),
  author_name: z.string().max(120),
  seo_title: z.string().max(200).transform((v) => v || null),
  seo_description: z.string().max(300).transform((v) => v || null),
});

export async function savePost(form: FormData) {
  const { profile } = await requireEditorWrite();
  const id = str(form, "id");
  const base = area(form);
  const here = id ? `${base}/blog/${id}` : `${base}/blog/new`;
  const raw = Object.fromEntries(["title", "slug", "excerpt", "body", "cover_url", "author_name", "seo_title", "seo_description"].map((k) => [k, str(form, k)]));
  if (!raw.slug) raw.slug = slugify(raw.title);
  raw.cover_url = str(form, "cover_upload") || raw.cover_url;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) back(here, parsed.error.issues[0].message, "error");
  const v = parsed.data!;
  const publish = form.get("published") === "on";
  const tags = str(form, "tags").split(",").map((t) => t.trim()).filter(Boolean).slice(0, 10);
  const sb = await createClient();
  const wanted = v.slug;
  v.slug = await uniqueSlug(sb, "posts", v.slug, id || undefined);
  // Go live on: a set date and time (IST) keeps a published post off the website until then; kept on a draft too, so an
  // admin's approval publishes it on that date. Empty: live now, or a published post keeps its original date.
  const at = str(form, "publish_at"), now = new Date().toISOString();
  if (at && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)) back(here, "Pick the go-live date and time, or leave it empty.", "error");
  let publishedAt: string | null = at ? new Date(`${at}:00+05:30`).toISOString() : null;
  if (!publishedAt && publish) {
    const { data: prev } = id ? await sb.from("posts").select("published_at").eq("id", id).maybeSingle() : { data: null };
    publishedAt = prev?.published_at && prev.published_at <= now ? prev.published_at : now;
  }
  const row = { ...v, tags, published: publish, published_at: publishedAt, author_name: v.author_name || profile.full_name };
  const { data, error } = id
    ? await sb.from("posts").update(row).eq("id", id).select("id").single()
    : await sb.from("posts").insert({ ...row, created_by: profile.id }).select("id").single();
  if (error || !data) back(here, error?.code === "23505" ? "Another post already uses this slug." : error?.message ?? "Could not save", "error");
  revalidatePath("/", "layout");
  const moved = v.slug !== wanted ? ` The address /blog/${wanted} was taken, so it's /blog/${v.slug}.` : "";
  const later = publishedAt && publishedAt > now ? meetingWhen(publishedAt) : null;
  back(`${base}/blog/${data!.id}`, (publish ? (later ? `Saved. It goes live on ${later}.` : "Saved and published.") : later ? `Saved as draft, to go live on ${later} once it's published.` : "Saved as draft.") + moved);
}

export async function deletePost(form: FormData) {
  await requireEditorWrite();
  const sb = await createClient();
  await sb.from("posts").delete().eq("id", str(form, "id"));
  revalidatePath("/", "layout");
  back(`${area(form)}/blog`, "Post deleted.");
}
