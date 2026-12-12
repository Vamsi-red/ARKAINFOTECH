import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

// A free web address: "docker-basics", else "docker-basics-2", "-3"… (ignores the row being edited).
// Used instead of failing the save, which used to lose the whole article/course form.
export async function uniqueSlug(sb: SupabaseClient<Database>, table: "posts" | "courses", slug: string, id?: string) {
  const { data } = await sb.from(table).select("id, slug").like("slug", `${slug}%`);
  const taken = new Set((data ?? []).filter((r) => r.id !== id).map((r) => r.slug));
  if (!taken.has(slug)) return slug;
  for (let n = 2; n < 1000; n++) { const s = `${slug.slice(0, 74)}-${n}`; if (!taken.has(s)) return s; }
  return `${slug.slice(0, 70)}-${Date.now().toString(36)}`;
}
