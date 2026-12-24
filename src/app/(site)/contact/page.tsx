import type { Metadata } from "next";
import { getContent, waHello, pageMeta } from "@/lib/content";
import { Crumbs, PageHead, SecHead, WaBtn } from "@/components/site/ui";
import { Enquiry } from "@/components/site/sections";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("contact", { title: "Contact", description: "Say hello or enrol. Email, phone, WhatsApp, Instagram and LinkedIn." });
}

export default async function Contact() {
  const { contact } = await getContent();
  const cards: { h: string; p: string; links: [string, string][] }[] = [
    { h: "Email", p: contact.email, links: [[`mailto:${contact.email}`, "Email"]] },
    { h: "Phone & WhatsApp", p: contact.phone, links: [[waHello(contact), "Chat"], [`tel:+91${contact.phone}`, "Call"]] },
    { h: "Instagram", p: contact.instagram_handle, links: [[contact.instagram, "Follow"]] },
    { h: "LinkedIn", p: contact.linkedin_name, links: [[contact.linkedin, "Connect"]] },
  ];
  return (
    <>
      <Crumbs items={[["Contact"]]} />
      <PageHead eyebrow="Contact" title="Say hello or enrol" lede="Send an enquiry, message us on WhatsApp, or call.">
        <WaBtn href={waHello(contact)} /><a className="btn ghost" href={`tel:+91${contact.phone}`}>Call {contact.phone}</a>
      </PageHead>
      <section className="pad wrap"><SecHead eyebrow="Get in touch" title="Reach us directly" />
        <div className="cc">{cards.filter((c) => c.p).map((c) => (
          <div className="c rise" key={c.h}><h3>{c.h}</h3><p>{c.p}</p>
            {c.links.map(([h, t]) => <a key={t} className="link" href={h} {...(h.startsWith("http") ? { target: "_blank", rel: "noopener" } : {})}>{t} </a>)}</div>
        ))}</div></section>
      <Enquiry />
    </>
  );
}
