import type { Metadata } from "next";
import { getContent, waLink, pageMeta } from "@/lib/content";
import { Crumbs, PageHead, SecHead, WaBtn } from "@/components/site/ui";
import { Cta } from "@/components/site/sections";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("careers", { title: "Careers", description: "Work with Arka Infotech: trainer, mentor, counsellor and internship roles. See open positions and apply." });
}

const PERKS = [
  { h: "Teach what you use", p: "Share real industry skills with students who want to get job-ready." },
  { h: "Flexible ways to work", p: "Full-time, part-time, weekend batches and freelance mentoring." },
  { h: "Grow with us", p: "A young, fast-growing team with room to take on more as we expand." },
];

// Open roles come from Website content → Careers: open roles. Applying = email (with a ready subject) or WhatsApp.
export default async function Careers() {
  const { careers, jobs, contact } = await getContent();
  const email = careers.email || contact.email;
  const mail = (role: string) => `mailto:${email}?subject=${encodeURIComponent(`Application: ${role}`)}&body=${encodeURIComponent(
    `Hi Arka Infotech team,\n\nI'd like to apply for: ${role}\n\nName:\nPhone:\nExperience:\nLinkedIn or CV link:\n\n(Please attach your CV.)\n`)}`;
  const wa = (role: string) => waLink(contact, `Hi Arka Infotech, I'd like to apply for: ${role}. Can I share my CV?`);
  return (
    <>
      <Crumbs items={[["Careers"]]} />
      <PageHead eyebrow="Careers" title={careers.title || "Work with us"}
        lede={careers.intro || "Help students build real careers in tech. We're looking for trainers, mentors and people who love teaching."}>
        <a className="btn" href="#openings">{jobs.length ? `See ${jobs.length} open role${jobs.length === 1 ? "" : "s"}` : "Send your CV"}</a>
      </PageHead>

      <section className="pad-s wrap"><div className="cards careers-perks">{PERKS.map((p) => <article className="card rise" key={p.h}><h3>{p.h}</h3><p>{p.p}</p></article>)}</div></section>

      <section className="pad wrap" id="openings">
        <SecHead eyebrow="Open roles" title={jobs.length ? "Current openings" : "No open roles right now"}
          lede={jobs.length ? "Open a role for details, then apply by email or WhatsApp." : "We're always happy to hear from good trainers and mentors. Send your CV and we'll be in touch when something fits."} />
        {jobs.length ? (
          <div className="jobs">{jobs.map((j) => (
            <details className="job rise" key={j.title}>
              <summary>
                <span><b>{j.title}</b>{j.summary ? <small>{j.summary}</small> : null}</span>
                <span className="job-tags">{[j.type, j.location, j.experience].filter(Boolean).map((t) => <em key={t}>{t}</em>)}</span>
              </summary>
              {j.details ? <ul>{j.details.split("\n").map((l) => l.replace(/^[-•*]\s*/, "").trim()).filter(Boolean).map((l) => <li key={l}>{l}</li>)}</ul> : null}
              <div className="btn-row"><a className="btn" href={mail(j.title)} data-track="cta_click" data-track-cta_text={`apply_email: ${j.title}`}>Apply by email</a>
                <WaBtn href={wa(j.title)} cls="ghost">Apply on WhatsApp</WaBtn></div>
            </details>
          ))}</div>
        ) : (
          <div className="btn-row" style={{ justifyContent: "center" }}><a className="btn" href={mail("General application")}>Email your CV</a><WaBtn href={wa("a trainer or mentor role")} cls="ghost">Message us on WhatsApp</WaBtn></div>
        )}
        <p className="muted" style={{ textAlign: "center", marginTop: 28 }}>Applications go to <a className="link" href={`mailto:${email}`}>{email}</a>. We reply to every application within a week.</p>
      </section>
      <Cta />
    </>
  );
}
