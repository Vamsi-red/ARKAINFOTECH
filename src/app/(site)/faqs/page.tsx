import type { Metadata } from "next";
import { getContent, pageMeta } from "@/lib/content";
import { Crumbs, Faqs, PageHead, TextTable } from "@/components/site/ui";
import { CompareTable, Cta } from "@/components/site/sections";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("faqs", { title: "FAQs", description: "Quick answers about courses, modes, internships, enrolment and certificates." });
}

export default async function FaqPage() {
  const { faqs } = await getContent();
  return (
    <>
      <Crumbs items={[["FAQs"]]} />
      <PageHead eyebrow="FAQ" title="Quick answers" lede="Everything you need to know before you enrol." />
      <Faqs items={faqs} eyebrow="Courses" title="Frequently asked questions" />
      <TextTable eyebrow="Compare" title="Self-Paced vs Mentor-Led"><CompareTable /></TextTable>
      <Cta />
    </>
  );
}
