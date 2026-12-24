import TrackOnMount from "@/components/TrackOnMount";
import { courseItem } from "@/lib/analytics";
import type { Metadata } from "next";
import { getCourses, getTracks, inr } from "@/lib/catalog";
import { getContent, pageMeta } from "@/lib/content";
import { Crumbs, Faqs, PhotoHead, SearchIcon, SecHead, TextTable } from "@/components/site/ui";
import { CompareTable, Enquiry } from "@/components/site/sections";
import { byBranch } from "@/lib/branches";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("courses", { title: "Courses", description: "Pick Data Science or DevOps, and learn self-paced or live with a mentor." });
}

export default async function Courses({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const code = ((await searchParams).code ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 30);
  const [courses, tracks, { faqs }] = await Promise.all([getCourses(), getTracks(), getContent()]);
  const modes = [...new Set(courses.map((c) => c.mode))];
  const trackName = (s: string) => tracks.find((t) => t.slug === s)?.name ?? s;
  return (
    <>
      <Crumbs items={[["Courses"]]} />
      <PhotoHead eyebrow="Courses" title="Industry-ready courses" lede="Data Science, DevOps, Full Stack, Cloud Computing and Cyber Security: learn self-paced or live with a mentor. Buy online and start learning straight away." img="/images/courses-header.webp">
        <a className="btn y" href="#programs">Browse courses</a><a className="btn white" href="#compare">Compare modes</a>
      </PhotoHead>
      <TrackOnMount event="view_item_list" params={{ item_list_name: "all_courses", items: courses.map((c) => courseItem(c, trackName(c.track))) }} />
      <section className="pad wrap" id="programs">
        <SecHead eyebrow="Special offer" title="Choose your domain" />
        <div className="cpd-layout">
          <aside className="cpd-side">
            {byBranch(tracks, courses).filter((b) => b.tracks.length).map((b) => (
              <div key={b.slug}><h4>{b.name}</h4>{b.tracks.map((t) => <label className="check" key={t.slug}><input type="checkbox" name="area" value={t.slug} data-branch={b.slug} /> {t.name}</label>)}</div>))}
            <div><h4>Mode</h4>{modes.map((m) => <label className="check" key={m}><input type="checkbox" name="type" value={m} /> {m}</label>)}</div>
          </aside>
          <div>
            <div className="search-in"><SearchIcon /><input type="search" placeholder="Search courses, e.g. Docker" aria-label="Search courses" /></div>
            <p className="count" style={{ textAlign: "left", margin: "0 0 16px" }} />
            <div className="cpd-list">
              {courses.map((c) => (
                <a className="cpd" href={`/courses/${c.slug}${code ? `?code=${code}` : ""}`} key={c.id} data-area={c.track} data-type={c.mode}
                  data-track="select_item" data-track-item_list_name="all_courses" data-track-item={JSON.stringify(courseItem(c, trackName(c.track)))}>
                  <div><div className="meta" style={{ marginBottom: 8 }}>{trackName(c.track)} · {c.mode}{c.duration ? ` · ${c.duration}` : ""}</div><h3>{c.title}</h3>
                    <p className="muted" style={{ margin: "6px 0 10px" }}>{c.summary}</p>
                    <div className="info">{c.included.map((i) => <span key={i}>{i}</span>)}{c.skills.map((s) => <span key={s} hidden>{s}</span>)}</div></div>
                  <div className="price">{c.original_fee ? <s>{inr(c.original_fee)}</s> : null}{inr(c.fee)}{c.original_fee && c.original_fee > c.fee ? <small>Save {inr(c.original_fee - c.fee)}</small> : null}</div>
                </a>
              ))}
            </div>
          </div>
        </div>
      </section>
      <TextTable eyebrow="Compare" title="Self-Paced vs Mentor-Led" id="compare"><CompareTable /></TextTable>
      <Faqs items={faqs} />
      <Enquiry />
    </>
  );
}
