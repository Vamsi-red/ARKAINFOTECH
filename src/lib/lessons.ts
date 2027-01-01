import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { byModule } from "./lms-core";
import { playerFor, tracksTime } from "./video";
import { bunnyOn } from "./bunny";

export type Lesson = { key: string; title: string; module: string | null; url: string | null; file_path: string | null; bunny_id: string | null; body: string | null; summary: string | null; starts_at: string | null };

// A course's lessons as one batch sees them: its videos (for every batch, or this one), then the batch's class recordings
// so far, grouped by module in the order modules first appear (recordings are their own module). Keys match
// lessons_watched.lesson and lesson_progress.lesson: the video's id, or "s-" + the class session's id.
export async function lessonsOf(db: SupabaseClient<Database>, courseId: string, batchId: string | null) {
  const [{ data: vids }, { data: recs }] = await Promise.all([
    db.from("course_resources").select("id, title, url, file_path, bunny_id, body, summary, module").eq("course_id", courseId).eq("kind", "video").or(batchId ? `batch_id.is.null,batch_id.eq.${batchId}` : "batch_id.is.null").order("sort_order").order("created_at"),
    batchId ? db.from("class_sessions").select("id, title, starts_at, recording_url, notes").eq("batch_id", batchId).not("recording_url", "is", null).lte("starts_at", new Date().toISOString()).order("starts_at")
      : Promise.resolve({ data: [] as { id: string; title: string | null; starts_at: string; recording_url: string | null; notes: string | null }[] }),
  ]);
  const all: Lesson[] = [
    ...(vids ?? []).map((v) => ({ key: v.id, title: v.title, module: v.module, url: v.url, file_path: v.file_path, bunny_id: v.bunny_id, body: v.body, summary: v.summary, starts_at: null })),
    ...(recs ?? []).map((c) => ({ key: `s-${c.id}`, title: c.title || "Class recording", module: "Class recordings", url: c.recording_url, file_path: null, bunny_id: null, body: c.notes, summary: null, starts_at: c.starts_at })),
  ];
  const groups = byModule(all), lessons = groups.flatMap((g) => g.lessons);
  return { lessons, groups, keys: lessons.map((l) => l.key) };
}

// A lesson whose video reports where it is: it counts as watched only once played to the end (no ticking it off by hand).
export async function playedOnly(db: SupabaseClient<Database>, key: string) {
  const l = key.startsWith("s-")
    ? (await db.from("class_sessions").select("url:recording_url").eq("id", key.slice(2)).maybeSingle()).data
    : (await db.from("course_resources").select("url, file_path, bunny_id").eq("id", key).maybeSingle()).data;
  return !!l && ((("file_path" in l && !!l.file_path) || ("bunny_id" in l && !!l.bunny_id && bunnyOn())) || (!!l.url && tracksTime(playerFor(l.url))));
}
