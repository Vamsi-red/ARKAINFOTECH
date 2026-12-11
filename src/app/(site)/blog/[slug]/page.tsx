import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPost, getPosts, postDate } from "@/lib/blog";
import { markdown, readingMinutes } from "@/lib/markdown";
import { getContent } from "@/lib/content";
import { Crumbs, U } from "@/components/site/ui";
import PostCard from "@/components/site/PostCard";
import { Enquiry } from "@/components/site/sections";

type P = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const p = await getPost((await params).slug);
  if (!p) return {};
  return { title: p.seo_title || p.title, description: p.seo_description || p.excerpt, robots: p.published ? undefined : { index: false },
    openGraph: { type: "article", title: p.seo_title || p.title, description: p.seo_description || p.excerpt, images: p.cover_url ? [p.cover_url] : undefined, publishedTime: p.published_at ?? undefined } };
}

export default async function Post({ params }: P) {
  const post = await getPost((await params).slug);
  if (!post) notFound();
  const [others, { contact }] = await Promise.all([getPosts(20), getContent()]);
  const related = others.filter((o) => o.id !== post.id).sort((a, b) => Number(b.tags.some((t) => post.tags.includes(t))) - Number(a.tags.some((t) => post.tags.includes(t)))).slice(0, 3);
  const site = process.env.NEXT_PUBLIC_SITE_URL || "";
  const share = `https://wa.me/?text=${encodeURIComponent(`${post.title} ${site}/blog/${post.slug}`)}`;
  return (
    <>
      <div className="progress" />
      <Crumbs items={[["Blog", "/blog"], [post.title]]} />
      {!post.published ? <p className="wrap" style={{ background: "#fff4d6", padding: "10px 16px", borderRadius: 10, marginBottom: 20 }}>Draft preview — only the Arka team can see this page.</p> : null}
      <section className="ph wrap" style={{ paddingBottom: 50 }}>
        <p className="eyebrow" style={{ justifyContent: "center" }}>{post.tags[0] ?? "Blog"}</p>
        <h1 className="reveal" style={{ fontSize: "clamp(36px,5vw,64px)" }}>{post.title}</h1>
        {post.excerpt ? <p className="lede">{post.excerpt}</p> : null}
        <div className="meta" style={{ justifyContent: "center", marginTop: 24 }}><span>{post.author_name || "Arka Infotech"} · {postDate(post.published_at)}</span><span className="rt">{readingMinutes(post.body)} min read</span></div>
      </section>
      <section className="wrap">
        {post.cover_url ? <div className="article-hero"><img data-par src={U(post.cover_url, 2000)} alt="" /></div> : null}
        <div className="article-body">
          <aside className="share"><p>SHARE</p><div>
            <a href={share} target="_blank" rel="noopener" aria-label="Share on WhatsApp"><svg><use href="#wa" /></svg></a>
            {contact.linkedin ? <a href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(`${site}/blog/${post.slug}`)}`} target="_blank" rel="noopener" aria-label="Share on LinkedIn">in</a> : null}
          </div></aside>
          <div className="prose" dangerouslySetInnerHTML={{ __html: markdown(post.body) }} />
        </div>
      </section>
      {related.length ? (
        <section className="pad wrap"><div className="sec-head"><p className="eyebrow">Keep reading</p><h2 className="h-sec reveal">More from the blog</h2></div>
          <div className="art-grid">{related.map((p) => <PostCard key={p.id} p={p} />)}</div></section>
      ) : null}
      <Enquiry title="Ready to start learning?" />
    </>
  );
}
