import "server-only";
import { createClient } from "./supabase/server";

// Everything that can reference an uploaded file, as one string to search for a storage path.
// ponytail: loads all content text each time; fine for a few hundred rows, index it if the blog grows huge.
export async function mediaUsage() {
  const sb = await createClient();
  const [c, t, tr, p, s] = await Promise.all([
    sb.from("courses").select("image_url, description"), sb.from("trainers").select("photo_url"), sb.from("tracks").select("image_url"),
    sb.from("posts").select("cover_url, body"), sb.from("site_content").select("value"),
  ]);
  return JSON.stringify([c.data, t.data, tr.data, p.data, s.data]);
}
