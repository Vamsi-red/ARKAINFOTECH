import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { PageTitle } from "@/components/app/ui";
import AtsChecker from "@/components/app/AtsChecker";

export const metadata: Metadata = { title: "ATS checker" };

export default async function AtsCheckerPage() {
  await requireStudent("/portal/ats-checker");
  return (
    <>
      <PageTitle title="ATS checker" sub="See how hiring software reads your resume: keywords, sections, length and impact. Your resume isn't saved." />
      <AtsChecker />
    </>
  );
}
