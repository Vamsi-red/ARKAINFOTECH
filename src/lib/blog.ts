import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";

export const getPosts = cache(async (limit = 100) => {
  const sb = await createClient();
  const { data } = await sb.from("posts").select("id, slug, title, excerpt, cover_url, tags, author_name, published_at, body")
    .eq("published", true).lte("published_at", new Date().toISOString()).order("published_at", { ascending: false }).limit(limit); // scheduled posts wait (editors could see them)
  return data ?? [];
});

// Published posts for everyone; editors also get drafts (RLS), so they can preview.
export const getPost = cache(async (slug: string) => {
  const sb = await createClient();
  const { data } = await sb.from("posts").select("*").eq("slug", slug).maybeSingle();
  return data;
});

export const postDate = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }) : "Draft");
