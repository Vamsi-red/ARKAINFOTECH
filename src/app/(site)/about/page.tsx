import type { Metadata } from "next";
import { getContent } from "@/lib/content";
import { getTrainers } from "@/lib/catalog";
import { Cards, Crumbs, MediaText, PageHead, Tiles, Timeline } from "@/components/site/ui";
import { Cta, Stats, Testimonials, Trainers } from "@/components/site/sections";

export const metadata: Metadata = { title: "About us", description: "Bridging college theory and workplace readiness through hands-on projects." };

export default async function About() {
  const [{ about, pillars, contact }, trainers] = await Promise.all([getContent(), getTrainers()]);
  const steps = [
    { title: "Choose your track", text: "Pick Data Science or DevOps, then learn self-paced or live with a mentor.", img: "https://images.unsplash.com/photo-1434030216411-0b793f4b4173?w=1200&q=80" },
    { title: "Enrol online or on WhatsApp", text: `Buy your course online with Razorpay, or message us on WhatsApp / call ${contact.phone}.`, img: "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=1200&q=80" },
    { title: "Learn by doing", text: "Hands-on labs and real tools from day one.", img: "https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=1200&q=80" },
    { title: "Build live projects", text: "Real-world builds you can showcase in interviews.", img: "https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=1200&q=80" },
    { title: "Certificate & internship support", text: "Receive a completion certificate and guided pathways into internships and careers.", img: "https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=1200&q=80" },
  ];
  return (
    <>
      <Crumbs items={[["About us"]]} />
      <PageHead eyebrow="Learn. Grow. Shine" title={about.headline} lede={about.lede} />
      <MediaText eyebrow="Our story" title={`“${about.quote}”`} paras={[about.story_1, about.story_2].filter(Boolean)} img={about.image}>
        <a className="btn" href="/courses">Explore courses</a>
      </MediaText>
      <Cards eyebrow="Purpose" title="Mission & vision" items={[
        { h: "Mission", p: about.mission, img: "https://images.unsplash.com/photo-1434030216411-0b793f4b4173?w=800&q=80" },
        { h: "Vision", p: about.vision, img: "https://images.unsplash.com/photo-1531482615713-2afd69097998?w=800&q=80" }]} />
      {pillars.length ? <Tiles title="What we stand for" names={pillars.map((p) => p.name)} eyebrow="Our focus" /> : null}
      <Trainers trainers={trainers} more />
      <Timeline eyebrow="How it works" title="From enquiry to job-ready" lede="Five simple steps from choosing a track to your certificate." steps={steps} />
      <Stats />
      <Testimonials />
      <Cta />
    </>
  );
}
