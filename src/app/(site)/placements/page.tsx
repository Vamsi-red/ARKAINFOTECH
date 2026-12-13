import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPlacements } from "@/lib/catalog";
import { Crumbs, PageHead } from "@/components/site/ui";
import { Cta, PlacedCards, Testimonials } from "@/components/site/sections";

export const metadata: Metadata = { title: "Placements", description: "Where Arka Infotech students work: real jobs and internships, shared with their permission." };

// Only exists once at least one student has agreed to be shown (Admin → Placements).
export default async function Placements() {
  const list = await getPlacements();
  if (!list.length) notFound();
  const companies = [...new Map(list.map((p) => [p.company.trim().toLowerCase(), p.company.trim()])).values()];
  const jobs = list.filter((p) => p.kind === "job").length, interns = list.length - jobs;
  return (
    <>
      <Crumbs items={[["Placements"]]} />
      <PageHead eyebrow="Outcomes" title="Where our students work"
        lede={`${list.length} student${list.length === 1 ? "" : "s"} placed at ${companies.length} compan${companies.length === 1 ? "y" : "ies"}: ${[jobs && `${jobs} job${jobs === 1 ? "" : "s"}`, interns && `${interns} internship${interns === 1 ? "" : "s"}`].filter(Boolean).join(" and ")}. Shared with each student's permission.`} />
      <section className="pad-s wrap placed">
        <ul className="placed-companies">{companies.map((c) => <li key={c}>{c}</li>)}</ul>
        <PlacedCards list={list} />
      </section>
      <Testimonials title="In their words" />
      <Cta />
    </>
  );
}
