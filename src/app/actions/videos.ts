"use server";
import { requireBatchWrite, requireEditorWrite } from "@/lib/auth";
import { bunnyOn, createVideo, deleteVideo, isBunnyId, uploadAuth } from "@/lib/bunny";
import { createAdminClient } from "@/lib/supabase/admin";

// Start a video upload: editors and admins for a course, a batch's trainer (or an admin) for that batch. Makes the empty
// video on Bunny and hands back a signed upload ticket; the form then saves the video id with the lesson.
// ponytail: a video whose form is never saved (the page left without saving) stays in the Bunny library; delete it there.
export async function startVideoUpload(scope: { batch?: string }, title: string) {
  if (scope.batch) await requireBatchWrite(scope.batch);
  else await requireEditorWrite();
  if (!bunnyOn()) return { error: "Video uploads aren't set up yet." };
  const id = await createVideo(title);
  return id ? uploadAuth(id) : { error: "Couldn't start the upload. Please try again." };
}

// Remove an upload that was never saved with a lesson: the Remove link under the upload box, or a different file picked.
// A video that a lesson or material uses is left alone (Remove on the lesson deletes that one).
export async function discardVideoUpload(scope: { batch?: string }, id: string) {
  if (scope.batch) await requireBatchWrite(scope.batch);
  else await requireEditorWrite();
  if (!isBunnyId(id)) return;
  const { count } = await createAdminClient().from("course_resources").select("id", { count: "exact", head: true }).eq("bunny_id", id);
  if (count === 0) await deleteVideo(id);
}
