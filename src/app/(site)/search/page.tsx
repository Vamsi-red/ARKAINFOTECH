import type { Metadata } from "next";
import { getCourses, getTracks } from "@/lib/catalog";
import { getContent } from "@/lib/content";
import { getPosts } from "@/lib/blog";
import { Crumbs, SearchIcon } from "@/components/site/ui";

export const metadata: Metadata = { title: "Search" };

export default async function Search() {
  const [courses, tracks, { faqs }, posts] = await Promise.all([getCourses(), getTracks(), getContent(), getPosts(50)]);
  const index = [
    ...courses.map((c) => ({ u: `/courses/${c.slug}`, t: c.title, d: `${c.summary} ${c.skills.join(", ")}` })),
    ...tracks.map((t) => ({ u: `/${t.slug}`, t: `${t.name} training`, d: t.lede })),
    { u: "/courses", t: "All courses", d: "Pick Data Science or DevOps, and learn self-paced or live with a mentor." },
    { u: "/about", t: "About us", d: "Bridging college theory and workplace readiness through hands-on projects." },
    { u: "/contact", t: "Contact", d: "Email, phone, WhatsApp, Instagram and LinkedIn." },
    ...faqs.map((f) => ({ u: "/faqs", t: f.q, d: f.a })),
    ...posts.map((p) => ({ u: `/blog/${p.slug}`, t: p.title, d: `${p.excerpt} ${p.tags.join(" ")}` })),
    { u: "/blog", t: "Blog", d: "Career guides, roadmaps and practical tips." },
    { u: "/privacy", t: "Privacy Policy", d: "How we use your information." },
    { u: "/disclaimer", t: "Disclaimer", d: "Courses, internships and offers." },
    { u: "/login", t: "Student login", d: "Sign in to your student portal." },
  ];
  return (
    <>
      <Crumbs items={[["Search"]]} />
      <section className="ph wrap"><p className="eyebrow" style={{ justifyContent: "center" }}>Search</p><h1 className="reveal">Search</h1>
        <div className="search-in" style={{ maxWidth: 640, margin: "30px auto 0" }}><SearchIcon /><input id="q" type="search" placeholder="Search courses and pages" aria-label="Search" /></div>
        <p id="rc" className="count" /></section>
      <section className="wrap" style={{ paddingBottom: 100 }}><div className="results" data-index={JSON.stringify(index)} /></section>
    </>
  );
}
