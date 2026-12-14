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

// Published courses only (the public catalogue), even when an admin is signed in.
// A course without its own image shows its track's image, so no card is ever blank.
export const getCourses = cache(async () => {
  const sb = await createClient();
  const [{ data }, tracks] = await Promise.all([sb.from("courses").select("*").eq("published", true).order("sort_order"), getTracks()]);
  const trackImg = new Map(tracks.map((t) => [t.slug, t.image_url]));
  return (data ?? []).map((c) => (c.image_url ? c : { ...c, image_url: trackImg.get(c.track ?? "") ?? null }));
});

export const getCourse = cache(async (slug: string) => {
  const sb = await createClient();
  const { data } = await sb.from("courses").select("*").eq("slug", slug).maybeSingle();
  if (!data || data.image_url) return data;
  return { ...data, image_url: (await getTracks()).find((t) => t.slug === data.track)?.image_url ?? null };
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
