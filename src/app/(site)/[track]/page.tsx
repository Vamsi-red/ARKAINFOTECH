import TrackOnMount from "@/components/TrackOnMount";
import { courseItem } from "@/lib/analytics";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCourses, getTracks, inr, modules } from "@/lib/catalog";
import { getContent, waHello } from "@/lib/content";
import { Cards, Crumbs, Faqs, Features, PhotoHead, Tiles, Timeline, WaBtn } from "@/components/site/ui";
import { Cta, Testimonials } from "@/components/site/sections";

type P = { params: Promise<{ track: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const slug = (await params).track;
  const t = (await getTracks()).find((x) => x.slug === slug);
  return t ? { title: `${t.name} training`, description: t.lede } : {};
}

const IMGS = ["/images/learn-1.webp", "/images/learn-2.webp", "/images/learn-3.webp", "/images/learn-4.webp", "/images/learn-5.webp"];

export default async function TrackPage({ params }: P) {
  const slug = (await params).track;
  const [tracks, all, { why, faqs, contact }] = await Promise.all([getTracks(), getCourses(), getContent()]);
  const t = tracks.find((x) => x.slug === slug);
  if (!t) notFound();
  const list = all.filter((c) => c.track === slug);
  const skills = [...new Set(list.flatMap((c) => c.skills))];
  const mods = list[0] ? modules(list[0]) : [];
  return (
    <>
      <TrackOnMount event="view_item_list" params={{ item_list_name: t.slug, items: list.map((c) => courseItem(c, t.name)) }} />
      <Crumbs items={[["Courses", "/courses"], [t.name]]} />
      <PhotoHead eyebrow={t.name} title={`${t.name} training`} lede={t.lede} img={t.image_url ?? ""}>
        <a className="btn y" href="#options">See courses</a><WaBtn href={waHello(contact)} cls="white" />
      </PhotoHead>
      <div id="options"><Cards eyebrow="Choose your mode" title={`${t.name} courses`} items={list.map((c) => ({ h: c.title, p: `${c.summary} ${inr(c.fee)}${c.original_fee ? ` (was ${inr(c.original_fee)})` : ""}.`, img: c.image_url, href: `/courses/${c.slug}`, link: "View course" }))} /></div>
      {skills.length ? <Tiles title="Skills you learn" names={skills} eyebrow="Tools" /> : null}
      <Timeline eyebrow="Course structure" title="How you’ll learn" lede="Hands-on modules that end in a real-world live project."
        steps={mods.map((m, i) => ({ title: m.title, text: m.description, img: IMGS[i % IMGS.length] }))} />
      <Features eyebrow="Why Arka" title="Practical skills, built for work." items={why} />
      <Testimonials />
      <Faqs items={faqs} />
      <Cta />
    </>
  );
}
