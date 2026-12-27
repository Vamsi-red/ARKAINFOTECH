import UnsavedGuard from "@/components/app/UnsavedGuard";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireEditor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { deletePost, savePost } from "@/app/actions/posts";
import { Flash, PageTitle } from "@/components/app/ui";
import Review, { ReviewPill } from "./Review";
import Confirm from "@/components/app/Confirm";
import Uploader from "@/components/app/Uploader";
import BodyEditor from "./BodyEditor";
import type { Area } from "./area";
import { meetingInput, meetingWhen } from "@/lib/work";

export const metadata: Metadata = { title: "Edit post" };

export async function EditPost({ params, searchParams, base }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }>; base: Area }) {
  const { profile } = await requireEditor(base);
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const isNew = id === "new";
  if (!isNew && !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sb = await createClient();
  const post = isNew ? null : (await sb.from("posts").select("*").eq("id", id).maybeSingle()).data;
  if (!isNew && !post) notFound();
  const isAdmin = profile.role === "admin";
  const by = isAdmin && post?.review_by ? (await sb.from("profiles").select("full_name").eq("id", post.review_by).maybeSingle()).data?.full_name : null;
  const F = "block";
  const later = !!post?.published_at && post.published_at > new Date().toISOString();
  return (
    <>
      <PageTitle title={post ? post.title : "New post"} sub={<><a className="underline" href={`${base}/blog`}>← All posts</a>{post ? <> · <ReviewPill row={post} /></> : null}</>}>
        {post ? <a className="btn-ghost" href={`/blog/${post.slug}`} target="_blank" rel="noopener">{post.published ? "View on website" : "Preview draft"}</a> : null}
      </PageTitle>
      <Flash ok={sp.ok} error={sp.error} />
      {post ? <Review kind="post" row={post} base={base} isAdmin={isAdmin} by={by} /> : null}
      <form action={savePost} className="grid gap-6 xl:grid-cols-[1fr_320px]"><UnsavedGuard />
        <input type="hidden" name="base" value={base} />{post ? <input type="hidden" name="id" value={post.id} /> : null}
        <div className="card space-y-4">
          <label className={F}><span className="label">Title *</span><input className="input text-lg font-semibold" name="title" required maxLength={200} defaultValue={post?.title} placeholder="e.g. DevOps roadmap for freshers in 2027" /></label>
          <label className={F}><span className="label">Short summary (shown on the blog list and Google)</span><textarea className="input min-h-20" name="excerpt" maxLength={400} defaultValue={post?.excerpt} /></label>
          <BodyEditor defaultValue={post?.body ?? ""} />
        </div>
        <div className="space-y-4">
          <div className="card space-y-3">
            {isAdmin || post?.published ? <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="published" className="h-4 w-4" defaultChecked={post?.published ?? false} /> Published (visible at /blog)</label>
              : <p className="muted text-sm">An admin puts posts on the website: save it, then send it for approval at the top of the page.</p>}
            <label className={F}><span className="label">Go live on (IST, optional)</span><input className="input" type="datetime-local" name="publish_at" defaultValue={later ? meetingInput(post!.published_at!) : ""} /></label>
            <p className="muted text-xs">{later ? `Scheduled: it goes live on ${meetingWhen(post!.published_at!)}. ` : ""}Leave empty to go live as soon as it&apos;s published; a later date keeps it off the website until then.</p>
            <button className="btn w-full">Save post</button>
          </div>
          <div className="card space-y-3">
            <Uploader bucket="public-media" folder="blog" name="cover_upload" accept="image/png,image/jpeg,image/webp,image/avif" label="Cover image" />
            <input className="input" name="cover_url" type="url" defaultValue={post?.cover_url ?? ""} placeholder="…or paste an image URL" aria-label="Cover image URL" />
            {post?.cover_url ? <img src={post.cover_url} alt="" className="aspect-[16/9] w-full rounded-lg object-cover" /> : null}
          </div>
          <div className="card space-y-3">
            <label className={F}><span className="label">Tags (comma separated)</span><input className="input" name="tags" defaultValue={post?.tags.join(", ")} placeholder="DevOps, Careers" /></label>
            <label className={F}><span className="label">Author</span><input className="input" name="author_name" defaultValue={post?.author_name || profile.full_name} /></label>
            <label className={F}><span className="label">URL slug (auto from title)</span><input className="input" name="slug" defaultValue={post?.slug} pattern="[a-z0-9\-]+" /></label>
          </div>
          <div className="card space-y-3">
            <p className="label">Google (optional)</p>
            <input className="input" name="seo_title" defaultValue={post?.seo_title ?? ""} placeholder="SEO title" aria-label="SEO title" maxLength={200} />
            <textarea className="input" name="seo_description" defaultValue={post?.seo_description ?? ""} placeholder="SEO description" aria-label="SEO description" maxLength={300} />
          </div>
        </div>
      </form>
      {post ? (
        <form action={deletePost} className="mt-8"><input type="hidden" name="base" value={base} /><input type="hidden" name="id" value={post.id} />
          <Confirm message={`Delete “${post.title}” permanently?`} className="btn-danger">Delete post</Confirm></form>
      ) : null}
    </>
  );
}
