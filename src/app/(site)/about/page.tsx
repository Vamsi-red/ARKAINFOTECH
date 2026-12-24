import type { Metadata } from "next";
import { getContent, pageMeta } from "@/lib/content";
import { getTrainers } from "@/lib/catalog";
import { Cards, Crumbs, MediaText, PageHead, Tiles, Timeline } from "@/components/site/ui";
import { Cta, Stats, Testimonials, Trainers } from "@/components/site/sections";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("about", { title: "About us", description: "Bridging college theory and workplace readiness through hands-on projects." });
}

export default async function About() {
  const [{ about, pillars, contact }, trainers] = await Promise.all([getContent(), getTrainers()]);
  const steps = [
    { title: "Choose your track", text: "Pick from Data Science, DevOps, Full Stack, Cloud Computing or Cyber Security, then learn self-paced or live with a mentor.", img: "/images/courses-header.webp" },
    { title: "Enrol online or on WhatsApp", text: `Buy your course online with Razorpay, or message us on WhatsApp / call ${contact.phone}.`, img: "/images/enquiry.webp" },
    { title: "Learn by doing", text: "Hands-on labs and real tools from day one.", img: "/images/about-coding.webp" },
    { title: "Build live projects", text: "Real-world builds you can showcase in interviews.", img: "/images/learn-5.webp" },
    { title: "Certificate & internship support", text: "Receive a completion certificate and guided pathways into internships and careers.", img: "/images/about-graduate.webp" },
  ];
  return (
    <>
      <Crumbs items={[["About us"]]} />
      <PageHead eyebrow="Learn. Grow. Shine" title={about.headline} lede={about.lede} />
      <MediaText eyebrow="Our story" title={`“${about.quote}”`} paras={[about.story_1, about.story_2].filter(Boolean)} img={about.image && !about.image.includes("images.unsplash.com") ? about.image : "/images/hero.webp"}>
        <a className="btn" href="/courses">Explore courses</a>
      </MediaText>
      <Cards eyebrow="Purpose" title="Mission & vision" items={[
        { h: "Mission", p: about.mission, img: "/images/about-classroom.webp" },
        { h: "Vision", p: about.vision, img: "/images/about-team.webp" }]} />
      {pillars.length ? <Tiles title="What we stand for" names={pillars.map((p) => p.name)} eyebrow="Our focus" /> : null}
      <Trainers trainers={trainers} more />
      <Timeline eyebrow="How it works" title="From enquiry to job-ready" lede="Five simple steps from choosing a track to your certificate." steps={steps} />
      <Stats />
      <Testimonials />
      <Cta />
    </>
  );
}
