import { getContent, waHello } from "@/lib/content";
import { getCourses, getTracks, getTrainers, inr } from "@/lib/catalog";
import { Features, Tiles, U, WaBtn, acc } from "@/components/site/ui";
import { Placed, CourseCards, Cta, Enquiry, Recognitions, Stats, Testimonials, Trainers, UpcomingBatches } from "@/components/site/sections";
import { getPosts } from "@/lib/blog";
import PostCard from "@/components/site/PostCard";

const ACCENTS = ["var(--plt)", "var(--cpd)", "var(--psc)", "var(--yellow)"];

export default async function Home() {
  const [{ home, why, skills, contact }, tracks, courses, posts] = await Promise.all([getContent(), getTracks(), getCourses(), getPosts(3)]);
  const trainers = await getTrainers();
  const slides = [
    ...tracks.map((t) => ({ tab: t.name, label: t.name.includes(" ") ? t.name.split(" ").map((w) => w[0]).join("") : t.name, title: t.name, text: t.lede, href: `/${t.slug}`, cta: `Explore ${t.name}`, img: t.image_url || home.hero_image })),
    { tab: "Mentor-Led", label: "Mentor", title: home.mentor_title, text: home.mentor_text, href: "/courses?mode=Mentor-Led", cta: "See mentor-led courses", img: "https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?w=2000&q=80" },
    { tab: "Infotech", label: "Arka", title: home.hero_title, text: home.hero_text, href: "/courses", cta: "Explore courses", img: home.hero_image },
  ];
  const last = slides.length - 1;
  const minFee = (mode: string) => Math.min(...courses.filter((c) => c.mode === mode).map((c) => c.fee));

  return (
    <>
      <h1 className="slide-label">{`Arka Infotech: ${tracks.length ? tracks.map((t) => t.name).join(", ").replace(/, ([^,]*)$/, " and $1") : "IT"} courses with live projects and internships`}</h1>
      <section className="hero">
        {slides.map((s, i) => (
          <div className={`slide${i === last ? " on" : ""}`} key={i}>
            <img src={U(s.img, 2000)} alt="" />
            <div className="copy">
              <p className="slide-label">{s.label} ({i + 1} of {slides.length})</p>
              <h2>{s.title}</h2>
              <p>{s.text}</p>
              <div className="btn-row"><a href={s.href} className="btn">{s.cta}</a>{i === last ? <WaBtn href={waHello(contact)} cls="white" /> : null}</div>
            </div>
          </div>
        ))}
        <div className="tabs" role="radiogroup" aria-label="Hero slides">
          {slides.map((s, i) => (
            <button className={`tab${i === last ? " on" : ""}`} role="radio" aria-checked={i === last} key={i} style={acc(ACCENTS[i % 4])}>
              <b>{s.label.toUpperCase()}</b><span>{s.tab}</span><i />
            </button>
          ))}
        </div>
      </section>

      <Recognitions />

      <Features eyebrow="Why Arka" title="Practical skills, built for work." items={why} />

      <section className="programs wrap">
        {tracks.map((t) => (
          <div className="prog" key={t.slug}>
            <div className="pimg"><img data-par src={U(t.image_url || home.hero_image, 1400)} alt="" /></div>
            <div className="rise"><p className="eyebrow">{t.name}</p><h3>{t.name}</h3><p>{t.lede}</p>
              <ul>{courses.filter((c) => c.track === t.slug).map((c) => <li key={c.id}><a href={`/courses/${c.slug}`}>{c.title} · {inr(c.fee)}</a></li>)}</ul>
              <a href={`/${t.slug}`} className="btn">Explore {t.name}</a></div>
          </div>
        ))}
        {courses.length ? (
          <div className="prog">
            <div className="pimg"><img data-par src={U("https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?w=1400&q=80", 1400)} alt="" /></div>
            <div className="rise"><p className="eyebrow">Special offer</p><h3>Self-Paced or Mentor-Led</h3>
              <p>Both cover the same practical syllabus, live projects, and certificate. Self-Paced is flexible; Mentor-Led adds live classes and direct doubt clearing.</p>
              <ul>
                {["Self-Paced", "Mentor-Led"].filter((m) => courses.some((c) => c.mode === m)).map((m) => <li key={m}><a href={`/courses?mode=${m}`}>{m} · from {inr(minFee(m))}</a></li>)}
                <li><a href="/courses#compare">Compare the two</a></li>
              </ul>
              <a href="/courses" className="btn">View all courses</a></div>
          </div>
        ) : null}
      </section>

      <CourseCards />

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
