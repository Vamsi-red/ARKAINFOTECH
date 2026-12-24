import type { Metadata } from "next";
import { pageMeta } from "@/lib/content";
import { notFound } from "next/navigation";
import { getPlacements, getTrainers } from "@/lib/catalog";
import { Crumbs, PageHead } from "@/components/site/ui";
import { Cta, PlacedCards, CompanyChips, companyList, Testimonials, Trainers } from "@/components/site/sections";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("placements", { title: "Placements", description: "Where Arka Infotech students work: real jobs and internships, shared with their permission." });
}

// Only exists once at least one student has agreed to be shown (Admin → Placements).
export default async function Placements() {
  const [list, trainers] = await Promise.all([getPlacements(), getTrainers()]);
  if (!list.length) notFound();
  const companies = companyList(list);
  const jobs = list.filter((p) => p.kind === "job").length, interns = list.length - jobs;
  return (
    <>
      <Crumbs items={[["Placements"]]} />
      <PageHead eyebrow="Outcomes" title="Where our students work"
        lede={`${list.length} student${list.length === 1 ? "" : "s"} placed at ${companies.length} compan${companies.length === 1 ? "y" : "ies"}: ${[jobs && `${jobs} job${jobs === 1 ? "" : "s"}`, interns && `${interns} internship${interns === 1 ? "" : "s"}`].filter(Boolean).join(" and ")}. Shared with each student's permission.`} />
      <section className="pad-s wrap placed">
        <CompanyChips list={companies} />
        <PlacedCards list={list} />
      </section>
      <Testimonials title="In their words" />
      <Trainers trainers={trainers} title="The trainers behind these results" more />
      <Cta />
    </>
  );
}
