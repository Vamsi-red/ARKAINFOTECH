import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { resumeFor, resumeText } from "@/lib/resume";
import { PageTitle } from "@/components/app/ui";
import AtsChecker from "@/components/app/AtsChecker";

export const metadata: Metadata = { title: "ATS checker" };

export default async function AtsCheckerPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { profile } = await requireStudent("/portal/ats-checker");
  const fromResume = (await searchParams).from === "resume";
  const initial = fromResume ? resumeText(await resumeFor(profile.id)) : "";
  return (
    <>
      <PageTitle title="ATS checker" sub={fromResume ? "Your resume from the Resume builder is filled in. Paste a job description to check it against a real opening." : "See how hiring software reads your resume: keywords, sections, length and impact. Your resume isn't saved."}>
        <a className="btn-ghost" href="/portal/resume">Resume builder</a>
      </PageTitle>
      <AtsChecker initialResume={initial} uid={profile.id} />
    </>
  );
}
