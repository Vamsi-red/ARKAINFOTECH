import type { MetadataRoute } from "next";
import { createPublicClient } from "@/lib/supabase/public";

export const revalidate = 3600;
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3243").replace(/\/$/, "");

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const db = createPublicClient();
  const [{ data: courses }, { data: tracks }, { data: posts }, { count: placed }, { count: trainerCount }] = await Promise.all([
    db.from("courses").select("slug, updated_at").eq("published", true),
    db.from("tracks").select("slug"),
    db.from("posts").select("slug, updated_at").eq("published", true).lte("published_at", new Date().toISOString()),
    db.from("public_placements").select("name", { count: "exact", head: true }),
    db.from("trainers").select("id", { count: "exact", head: true }).eq("published", true),
  ]);
  const page = (path: string, priority: number, lastModified?: string) => ({ url: `${SITE}${path}`, priority, lastModified: lastModified ? new Date(lastModified) : undefined });
  return [
    page("/", 1), page("/courses", 0.9), page("/about", 0.6), page("/contact", 0.6), page("/careers", 0.5), page("/enrol", 0.6), page("/faqs", 0.5), page("/blog", 0.7),
    page("/privacy", 0.2), page("/disclaimer", 0.2), ...(placed ? [page("/placements", 0.7)] : []), ...(trainerCount ? [page("/trainers", 0.6)] : []),
    ...(tracks ?? []).map((t) => page(`/${t.slug}`, 0.8)),
    ...(courses ?? []).map((c) => page(`/courses/${c.slug}`, 0.9, c.updated_at)),
    ...(posts ?? []).map((p) => page(`/blog/${p.slug}`, 0.6, p.updated_at)),
  ];
}
