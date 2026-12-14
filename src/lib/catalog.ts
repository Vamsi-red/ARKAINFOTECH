import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";
import type { Tables } from "./database.types";

export type Course = Tables<"courses">;
export type Track = Tables<"tracks">;
export type Trainer = Tables<"trainers">;
export type Testimonial = Tables<"testimonials">;
export type Module = { title: string; description: string };

export const inr = (rupees: number) => "₹" + rupees.toLocaleString("en-IN");
export const modules = (c: Course) => (Array.isArray(c.syllabus) ? (c.syllabus as Module[]) : []);

export const getTracks = cache(async () => {
  const sb = await createClient();
  const { data } = await sb.from("tracks").select("*").order("sort_order");
  return data ?? [];
});

// Course images: one uploaded in admin wins. Otherwise the built-in image for that course (public/images/courses),
// otherwise its track's image, so no card is ever blank. The stock photos the site started with count as "none".
const BUILT_IN = new Set(["data-science-self-paced", "data-science-mentor-led", "data-science-advanced-self-paced", "data-science-advanced-mentor-led",
  "devops-self-paced", "devops-mentor-led", "full-stack-development-self-paced", "full-stack-development-mentor-led",
  "cloud-computing-self-paced", "cloud-computing-mentor-led", "cyber-security-self-paced", "cyber-security-mentor-led"]);
const own = (url: string | null) => (url && !url.includes("images.unsplash.com") ? url : null);
const withImage = <C extends { slug: string; track: string | null; image_url: string | null }>(c: C, tracks: { slug: string; image_url: string | null }[]): C =>
  ({ ...c, image_url: own(c.image_url) ?? (BUILT_IN.has(c.slug) ? `/images/courses/${c.slug}.webp` : null) ?? tracks.find((t) => t.slug === c.track)?.image_url ?? null });

// Published courses only (the public catalogue), even when an admin is signed in.
export const getCourses = cache(async () => {
  const sb = await createClient();
  const [{ data }, tracks] = await Promise.all([sb.from("courses").select("*").eq("published", true).order("sort_order"), getTracks()]);
  return (data ?? []).map((c) => withImage(c, tracks));
});

export const getCourse = cache(async (slug: string) => {
  const sb = await createClient();
  const { data } = await sb.from("courses").select("*").eq("slug", slug).maybeSingle();
  return data ? withImage(data, await getTracks()) : data;
});

export const getTestimonials = cache(async () => {
  const sb = await createClient();
  const { data } = await sb.from("testimonials").select("*").eq("published", true).order("sort_order");
  return data ?? [];
});

export const getTrainers = cache(async (courseId?: string) => {
  const sb = await createClient();
  if (courseId) {
    const { data } = await sb.from("course_trainers").select("trainers(*)").eq("course_id", courseId);
    return (data ?? []).map((r) => r.trainers).filter((t): t is Trainer => !!t && t.published);
  }
  const { data } = await sb.from("trainers").select("*").eq("published", true).order("sort_order");
  return data ?? [];
});

// Placements students agreed to share (safe columns only, via the public_placements view). Empty = hide the page and links.
export const getPlacements = cache(async () => {
  const sb = await createClient();
  const { data } = await sb.from("public_placements").select("name, company, role, kind, offer_date, photo_url, company_logo_url, course_title").order("offer_date", { ascending: false, nullsFirst: false }).limit(500);
  return data ?? [];
});
