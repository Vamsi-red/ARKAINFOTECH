import { readingMinutes } from "@/lib/markdown";
import { postDate } from "@/lib/blog";
import { U } from "./ui";

type P = { slug: string; title: string; excerpt: string; cover_url: string | null; tags: string[]; published_at: string | null; body: string };
const FALLBACK = "https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=800&q=80";

export default function PostCard({ p }: { p: P }) {
  return (
    <a className="art rise" href={`/blog/${p.slug}`}>
      <div className="ph-img"><img src={U(p.cover_url || FALLBACK, 800)} alt="" loading="lazy" /></div>
      <div className="meta"><span>{p.tags[0] ?? "Blog"} · {postDate(p.published_at)}</span><span className="rt">{readingMinutes(p.body)} min read</span></div>
      <h3>{p.title}</h3><p>{p.excerpt}</p>
    </a>
  );
}
