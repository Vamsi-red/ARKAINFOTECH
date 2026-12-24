import "server-only";
import { cache } from "react";
import type { Metadata } from "next";
import { createClient } from "./supabase/server";

// Editable website content (admin → Website content). Shapes match supabase/seed.sql.
export type Brand = { name: string; legal_name: string; tagline: string; footer_blurb: string };
export type Contact = {
  email: string; phone: string; whatsapp: string; instagram: string; instagram_handle: string;
  linkedin: string; linkedin_name: string; location: string; google_review_url: string;
};
export type Home = {
  hero_title: string; hero_text: string; hero_image: string; mentor_title: string; mentor_text: string;
  offer_title: string; offer_text: string; recognition_title?: string; partners_title?: string; partners_text?: string;
};
export type About = {
  headline: string; lede: string; quote: string; story_1: string; story_2: string; mission: string; vision: string; image: string;
};
export type OfferPopup = {
  enabled: string; eyebrow: string; title: string; subtitle: string; code: string; ends_at: string; button: string;
  scroll_percent: string; delay_seconds: string; show_again_days: string;
};
export type ContentMap = {
  offer_popup: OfferPopup | null;
  announcement: { text?: string; link?: string; link_text?: string; ends_at?: string };
  seo: Record<string, string | undefined>;
  recognitions: { name: string; logo: string; link: string }[];
  partners: { name: string; logo: string; kind?: string; link?: string }[];
  careers: { title?: string; intro?: string; email?: string };
  jobs: { title: string; type?: string; location?: string; experience?: string; summary?: string; details?: string }[];
  brand: Brand; contact: Contact; home: Home; about: About;
  why: { title: string; text: string }[];
  stats: { value: string; label: string }[];
  skills: { name: string }[];
  compare: { label: string; self: string; mentor: string }[];
  faqs: { q: string; a: string }[];
  pillars: { name: string }[];
  privacy: { title: string; text: string }[];
  disclaimer: { title: string; text: string }[];
};

export const getContent = cache(async (): Promise<ContentMap> => {
  const sb = await createClient();
  const { data } = await sb.from("site_content").select("key, value");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const map: Record<string, any> = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
  return {
    brand: { name: "Arka Infotech", legal_name: "Arka Infotech Pvt. Ltd", tagline: "Learn. Grow. Shine.", footer_blurb: "", ...map.brand },
    contact: { email: "", phone: "", whatsapp: "", instagram: "", instagram_handle: "", linkedin: "", linkedin_name: "", location: "", google_review_url: "", ...map.contact },
    home: map.home ?? {},
    offer_popup: map.offer_popup ?? null, announcement: map.announcement ?? {}, seo: map.seo ?? {},
    recognitions: (map.recognitions ?? []).filter((r: { logo?: string }) => r.logo),
    partners: (map.partners ?? []).filter((r: { logo?: string; name?: string }) => r.logo && r.name),
    careers: map.careers ?? {}, jobs: (map.jobs ?? []).filter((j: { title?: string }) => j.title),
    about: map.about ?? {},
    why: map.why ?? [], stats: map.stats ?? [], skills: map.skills ?? [], compare: map.compare ?? [],
    faqs: map.faqs ?? [], pillars: map.pillars ?? [], privacy: map.privacy ?? [], disclaimer: map.disclaimer ?? [],
  } as ContentMap;
});

// A public page's metadata: its own, with the title and description typed in Website content → Google titles on top.
export async function pageMeta(page: string, own: Metadata = {}): Promise<Metadata> {
  const { seo } = await getContent();
  const title = seo[`${page}_title`]?.trim(), description = seo[`${page}_description`]?.trim();
  return { ...own, ...(title ? { title: { absolute: title } } : {}), ...(description ? { description } : {}) };
}

export const waLink = (c: Contact, text: string) => `https://wa.me/${c.whatsapp}?text=${encodeURIComponent(text)}`;
export const waHello = (c: Contact) => waLink(c, "Hi Arka Infotech, I would like to know more about your courses and enrolment process.");
