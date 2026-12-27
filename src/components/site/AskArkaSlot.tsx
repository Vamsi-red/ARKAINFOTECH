import { getContent } from "@/lib/content";
import { getCourses, getPlacements, getTracks, inr } from "@/lib/catalog";
import { allUpcomingBatches } from "@/lib/sales";
import { peekSession } from "@/lib/auth";
import AskArka, { type Kb } from "./AskArka";

// Server side of the "Ask Arka" helper: everything it can answer from, read live from the site's own data.
export default async function AskArkaSlot() {
  const [{ faqs, contact }, courses, tracks, batches, placed, { profile }] = await Promise.all([getContent(), getCourses(), getTracks(), allUpcomingBatches(12), getPlacements(), peekSession()]);
  const trackName = new Map(tracks.map((t) => [t.slug, t.name]));
  const kb: Kb = {
    courses: courses.map((c) => ({ title: c.title, href: `/courses/${c.slug}`, fee: inr(c.fee), was: c.original_fee ? inr(c.original_fee) : "", mode: c.mode, duration: c.duration ?? "", track: trackName.get(c.track ?? "") ?? "", summary: c.summary ?? "" })),
    tracks: tracks.filter((t) => courses.some((c) => c.track === t.slug)).map((t) => ({ name: t.name, href: `/${t.slug}` })),
    batches: batches.map((b) => ({ course: b.courses.title, href: `/courses/${b.courses.slug}`, name: b.name, starts: new Date(b.starts_on + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }), left: b.seats_left })),
    faqs: faqs ?? [],
    placements: { count: placed.length, companies: [...new Set(placed.map((p) => p.company.trim()))].slice(0, 6) },
    contact: { phone: contact.phone, whatsapp: contact.whatsapp, email: contact.email, location: contact.location },
  };
  return <AskArka kb={kb} name={profile?.full_name?.trim().split(/\s+/)[0] ?? ""} />;
}
