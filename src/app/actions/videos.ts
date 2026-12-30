"use server";
import { requireBatchWrite, requireEditorWrite } from "@/lib/auth";
import { bunnyOn, createVideo, uploadAuth } from "@/lib/bunny";

// Start a video upload: editors and admins for a course, a batch's trainer (or an admin) for that batch. Makes the empty
// video on Bunny and hands back a signed upload ticket; the form then saves the video id with the lesson.
// ponytail: a video whose form is never saved stays in the Bunny library; remove such leftovers there if they pile up.
export async function startVideoUpload(scope: { batch?: string }, title: string) {
  if (scope.batch) await requireBatchWrite(scope.batch);
  else await requireEditorWrite();
  if (!bunnyOn()) return { error: "Video uploads aren't set up yet." };
  const id = await createVideo(title);
  return id ? uploadAuth(id) : { error: "Couldn't start the upload. Please try again." };
}
