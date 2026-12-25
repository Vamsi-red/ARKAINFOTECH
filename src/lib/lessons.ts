import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

// A course's lessons as one batch sees them: its videos (for every batch, or this one), then the batch's class recordings
// so far. Keys match lessons_watched.lesson: the video's id, or "s-" + the class session's id.
export async function lessonsOf(db: SupabaseClient<Database>, courseId: string, batchId: string | null) {
  const [{ data: vids }, { data: recs }] = await Promise.all([
    db.from("course_resources").select("id, title, url, file_path, body").eq("course_id", courseId).eq("kind", "video").or(batchId ? `batch_id.is.null,batch_id.eq.${batchId}` : "batch_id.is.null").order("sort_order"),
    batchId ? db.from("class_sessions").select("id, title, starts_at, recording_url, notes").eq("batch_id", batchId).not("recording_url", "is", null).lte("starts_at", new Date().toISOString()).order("starts_at")
      : Promise.resolve({ data: [] as { id: string; title: string | null; starts_at: string; recording_url: string | null; notes: string | null }[] }),
  ]);
  return { vids: vids ?? [], recs: recs ?? [], keys: [...(vids ?? []).map((v) => v.id), ...(recs ?? []).map((c) => `s-${c.id}`)] };
}
