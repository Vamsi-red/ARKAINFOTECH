import type { Metadata } from "next";
import { requireEditor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty, Flash, PageTitle, day } from "@/components/app/ui";
import { ReviewPill } from "./Review";
import type { Area } from "./area";

export const metadata: Metadata = { title: "Blog" };

export async function Posts({ searchParams, base }: { searchParams: Promise<{ ok?: string; error?: string }>; base: Area }) {
  await requireEditor(base);
  const sp = await searchParams;
  const sb = await createClient(), now = new Date().toISOString();
  const { data: posts } = await sb.from("posts").select("id, slug, title, excerpt, published, published_at, updated_at, tags, cover_url, review_at, review_note").order("updated_at", { ascending: false });
  return (
    <>
      <PageTitle title="Blog" sub="Articles shown at /blog. Drafts are only visible to the Arka team."><a className="btn" href={`${base}/blog/new`}>+ New post</a></PageTitle>
      <Flash ok={sp.ok} error={sp.error} />
      {posts?.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{posts.map((p) => (
          <a key={p.id} href={`${base}/blog/${p.id}`} className="card flex flex-col overflow-hidden p-0 transition hover:ring-brand">
            {p.cover_url ? <img src={p.cover_url} alt="" className="aspect-[16/9] w-full object-cover" /> : <div className="aspect-[16/9] w-full bg-gradient-to-br from-brand to-navy" />}
            <div className="flex flex-1 flex-col p-5">
              <div className="mb-2 flex items-center gap-2"><ReviewPill row={p} /><span className="muted">{p.published ? (p.published_at && p.published_at > now ? `goes live ${day(p.published_at)}` : day(p.published_at)) : `edited ${day(p.updated_at)}`}</span></div>
              <p className="font-semibold text-navy">{p.title}</p>
              <p className="muted mt-1 line-clamp-2 flex-1">{p.excerpt}</p>
              {p.tags.length ? <p className="mt-3 text-xs text-slate-500">{p.tags.map((t) => `#${t}`).join(" ")}</p> : null}
            </div>
          </a>
        ))}</div>
      ) : <Empty>No posts yet. <a className="font-semibold text-brand-600 underline" href={`${base}/blog/new`}>Write the first one</a></Empty>}
    </>
  );
}
