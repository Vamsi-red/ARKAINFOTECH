import type { Metadata } from "next";
import { getContent, pageMeta, waHello } from "@/lib/content";
import { getCourses, getTracks, getTrainers } from "@/lib/catalog";
import { byBranch } from "@/lib/branches";
import { BranchIcon } from "@/components/site/Chrome";
import { Features, Tiles, U, WaBtn, acc } from "@/components/site/ui";
import { Placed, Cta, Enquiry, Partners, Recognitions, Stats, Testimonials, Trainers, UpcomingBatches } from "@/components/site/sections";
import { getPosts } from "@/lib/blog";
import PostCard from "@/components/site/PostCard";
import { isNewYear } from "@/components/site/NewYear";
import Fireworks from "@/components/site/Fireworks";

// the layout's title and description, unless Website content → Google titles has the home page's
export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("home");
}

// New Year fireworks: to the right of the slide text on wide screens, under it on phones
const SKY_WIDE: [number, number, number, number] = [0.5, 0.94, 0.12, 0.48], SKY_PHONE: [number, number, number, number] = [0.15, 0.85, 0.5, 0.66];
const ACCENTS = ["var(--plt)", "var(--cpd)", "var(--psc)", "var(--yellow)"];

export default async function Home() {
  const [{ home, why, skills, contact }, tracks, courses, posts] = await Promise.all([getContent(), getTracks(), getCourses(), getPosts(3)]);
  const trainers = await getTrainers();
  const branches = byBranch(tracks, courses);
  const domains = (b: (typeof branches)[number]) => {
    const n = b.tracks.map((t) => t.name);
    return n.length > 4 ? `${n.slice(0, 4).join(", ")} and ${n.length - 4} more` : n.join(", ").replace(/, ([^,]*)$/, " and $1");
  };
  // The intro slide shows first and has no tab; then one slide + tab per branch (CSE / IT, ECE, …).
  const intro = { label: "Arka", title: home.hero_title, text: home.hero_text, href: "/courses", cta: "Explore courses", img: home.hero_image };
  const slides = [intro, ...branches.map((b) => b.tracks.length
    ? { label: b.name, title: b.full, text: `${domains(b)}: ${b.courses} course${b.courses === 1 ? "" : "s"}, self-paced or mentor-led.`, href: `/courses?branch=${b.slug}`, cta: `Explore ${b.name} courses`, img: b.tracks.find((t) => t.image_url)?.image_url || home.hero_image }
    : { label: b.name, title: b.full, text: "Courses are coming soon. Talk to a counsellor about what's available for your branch.", href: waHello(contact), cta: "Ask a counsellor", img: home.hero_image })];

  return (
    <>
      <h1 className="slide-label">{`Arka Infotech: ${branches.filter((b) => b.tracks.length).map((b) => b.name).join(", ").replace(/, ([^,]*)$/, " and $1") || "IT"} courses with live projects and internships`}</h1>
      <section className="hero">
        {slides.map((s, i) => (
          <div className={`slide${i === 0 ? " on" : ""}`} key={i}>
            <img src={U(s.img, 2000)} alt="" />
            <div className="copy">
              <p className="slide-label">{s.label} ({i + 1} of {slides.length})</p>
              <h2>{s.title}</h2>
              <p>{s.text}</p>
              <div className="btn-row"><a href={s.href} className="btn">{s.cta}</a>{i === 0 ? <WaBtn href={waHello(contact)} cls="white" /> : null}</div>
            </div>
          </div>
        ))}
        {isNewYear() ? <Fireworks area={SKY_WIDE} narrow={SKY_PHONE} /> : null}
        <div className="tabs" role="radiogroup" aria-label="Hero slides">
          {branches.map((b, i) => (
            <button className="tab" role="radio" aria-checked={false} key={b.slug} style={acc(ACCENTS[i % 4])}>
              <b>{b.name.toUpperCase()}</b><span>{b.full}</span><i />
            </button>
          ))}
        </div>
      </section>

      <Recognitions />

      <Features eyebrow="Why Arka" title="Practical skills, built for work." items={why} />

      <Partners />

      <section className="pad wrap branches">
        <div className="sec-head"><p className="eyebrow">Programs</p><h2 className="h-sec reveal">Choose your branch</h2>
          <p className="lede">Courses grouped by your branch of study. Pick yours to see its domains, then learn self-paced or live with a mentor.</p></div>
        <div className="br-grid">{branches.map((b) => (
          <article className="br-card rise" key={b.slug}>
            <div className="br-top"><i><BranchIcon d={b.icon} /></i><div><h3>{b.name}</h3><p>{b.full}</p></div></div>
            {b.tracks.length ? <>
              <ul>{b.tracks.slice(0, 8).map((t) => <li key={t.slug}><a href={`/${t.slug}`}>{t.name}</a></li>)}{b.tracks.length > 8 ? <li><a href={`/courses?branch=${b.slug}`}>+{b.tracks.length - 8} more</a></li> : null}</ul>
              <a className="link" href={`/courses?branch=${b.slug}`}>{b.courses} course{b.courses === 1 ? "" : "s"} →</a></>
              : <><p className="muted">Courses coming soon.</p><a className="link" href={waHello(contact)} target="_blank" rel="noopener">Ask a counsellor →</a></>}
          </article>))}</div>
      </section>

      <UpcomingBatches />

      <Trainers trainers={trainers} more />

      {skills.length ? <Tiles title="Skills you learn" names={skills.map((s) => s.name)} eyebrow="Tools" /> : null}
      <Stats />
      <Placed />
      <Testimonials />
      {posts.length ? (
        <section className="pad wrap"><div className="sec-head"><p className="eyebrow">From the blog</p><h2 className="h-sec reveal">Guides for your tech career</h2></div>
          <div className="art-grid">{posts.map((p) => <PostCard key={p.id} p={p} />)}</div>
          <div className="btn-row" style={{ marginTop: 40, justifyContent: "center" }}><a className="btn ghost" href="/blog">All articles</a></div></section>
      ) : null}
      <Enquiry />
      <Cta />
    </>
  );
}
