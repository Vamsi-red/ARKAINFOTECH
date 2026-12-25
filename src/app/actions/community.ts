"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notify } from "@/lib/notify";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const KINDS = ["qa", "intro", "project"] as const;
const go = (slug: string, kind: string, msg: string, kind2: "ok" | "error" = "ok", hash = ""): never =>
  redirect(`/portal/courses/${slug}/community?tab=${kind}&${kind2}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`);

// Course discussions. Who may read, post and remove is checked by the database (enrolled students with access,
// the course's trainers and admins), so these write with the signed-in person's own client.
export async function addPost(form: FormData) {
  const { profile } = await requireStudent("/portal/courses");
  const courseId = str(form, "course_id"), slug = str(form, "slug"), kind = str(form, "kind") as (typeof KINDS)[number];
  const title = str(form, "title").slice(0, 150), body = str(form, "body").slice(0, 4000), url = str(form, "url");
  if (!isId(courseId) || !/^[a-z0-9-]+$/.test(slug) || !KINDS.includes(kind)) redirect("/portal/courses");
  if (title.length < 3) go(slug, kind, "Add a title (3 characters or more).", "error");
  if (!body) go(slug, kind, "Write something first.", "error");
  if (url && !/^https:\/\/\S+$/.test(url)) go(slug, kind, "The link should start with https://", "error");
  const { data: p, error } = await (await createClient()).from("discussion_posts").insert({ course_id: courseId, kind, title, body, url: url ? url.slice(0, 500) : null }).select("id").single();
  if (error || !p) go(slug, kind, "Only students of this course and its trainers can post here.", "error");
  // a question: the course's trainers hear about it
  if (kind === "qa") {
    const db = createAdminClient();
    const [{ data: bs }, { data: cts }] = await Promise.all([
      db.from("batches").select("trainer_id").eq("course_id", courseId).not("trainer_id", "is", null),
      db.from("course_trainers").select("trainer_id").eq("course_id", courseId),
    ]);
    const to = [...new Set([...(bs ?? []), ...(cts ?? [])].map((x) => x.trainer_id!))].filter((id) => id !== profile.id);
    await notify(to.map((user_id) => ({ user_id, title: `New question: ${title}`, body: `${profile.full_name || "A student"}: ${body.slice(0, 200)}`, url: `/portal/courses/${slug}/community?tab=qa#p-${p!.id}` })));
  }
  revalidatePath(`/portal/courses/${slug}/community`);
  go(slug, kind, "Posted.", "ok", `p-${p!.id}`);
}

export async function addReply(form: FormData) {
  const { profile } = await requireStudent("/portal/courses");
  const postId = str(form, "post_id"), slug = str(form, "slug"), kind = str(form, "kind"), body = str(form, "body").slice(0, 2000);
  if (!isId(postId) || !/^[a-z0-9-]+$/.test(slug)) redirect("/portal/courses");
  if (!body) go(slug, kind, "Write a reply first.", "error", `p-${postId}`);
  const sb = await createClient();
  const { error } = await sb.from("discussion_replies").insert({ post_id: postId, body });
  if (error) go(slug, kind, "You can't reply here.", "error", `p-${postId}`);
  const { data: post } = await sb.from("discussion_posts").select("author_id, title").eq("id", postId).maybeSingle();
  if (post && post.author_id !== profile.id)
    await notify([{ user_id: post.author_id, title: `${profile.full_name || "Someone"} replied: ${post.title}`, body: body.slice(0, 300), url: `/portal/courses/${slug}/community?tab=${kind}#p-${postId}` }]);
  revalidatePath(`/portal/courses/${slug}/community`);
  go(slug, kind, "Reply posted.", "ok", `p-${postId}`);
}

export async function removePost(form: FormData) {
  await requireStudent("/portal/courses");
  const id = str(form, "id"), slug = str(form, "slug"), kind = str(form, "kind"), reply = str(form, "reply") === "1";
  if (!isId(id) || !/^[a-z0-9-]+$/.test(slug)) redirect("/portal/courses");
  const sb = await createClient();
  const { data } = reply ? await sb.from("discussion_replies").delete().eq("id", id).select("id") : await sb.from("discussion_posts").delete().eq("id", id).select("id");
  revalidatePath(`/portal/courses/${slug}/community`);
  go(slug, kind, data?.length ? "Removed." : "You can only remove your own posts.", data?.length ? "ok" : "error");
}
