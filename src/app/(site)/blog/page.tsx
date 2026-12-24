import type { Metadata } from "next";
import { pageMeta } from "@/lib/content";
import { getPosts } from "@/lib/blog";
import { Crumbs, PageHead } from "@/components/site/ui";
import PostCard from "@/components/site/PostCard";
import { Cta } from "@/components/site/sections";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("blog", { title: "Blog", description: "Career guides, roadmaps and practical tips for IT learners: Data Science, DevOps, Full Stack, Cloud and Cyber Security." });
}

export default async function Blog({ searchParams }: { searchParams: Promise<{ tag?: string }> }) {
  const tag = (await searchParams).tag ?? "";
  const all = await getPosts();
  const tags = [...new Set(all.flatMap((p) => p.tags))].slice(0, 12);
  const posts = tag ? all.filter((p) => p.tags.includes(tag)) : all;
  return (
    <>
      <Crumbs items={[["Blog"]]} />
      <PageHead eyebrow="Blog" title="Learn. Grow. Shine." lede="Career guides, roadmaps and practical tips for IT learners: Data Science, DevOps, Full Stack, Cloud and Cyber Security." />
      <section className="pad-s wrap" style={{ paddingBottom: 100 }}>
        {tags.length ? <div className="chips"><a className={`chip${tag ? "" : " on"}`} href="/blog">All</a>{tags.map((t) => <a key={t} className={`chip${t === tag ? " on" : ""}`} href={`/blog?tag=${encodeURIComponent(t)}`}>{t}</a>)}</div> : null}
        {posts.length ? <div className="art-grid">{posts.map((p) => <PostCard key={p.id} p={p} />)}</div>
          : <p className="lede" style={{ textAlign: "center" }}>New articles are on the way. Meanwhile, <a href="/courses" style={{ textDecoration: "underline" }}>explore our courses</a>.</p>}
      </section>
      <Cta />
    </>
  );
}
