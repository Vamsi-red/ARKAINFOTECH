import type { Metadata } from "next";
import { Content } from "@/app/(app)/_content/Content";

export const metadata: Metadata = { title: "Job postings" };

export default function Page({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  return <Content base="/hr" searchParams={searchParams} only={["jobs", "careers"]}
    page={{ path: "/hr/jobs", title: "Job postings", sub: "Roles shown on the public Careers page (/careers). Fill an empty row to post a job, tick remove when it's filled, and save. Goes live at once. Candidates for each role are under Hiring." }} />;
}
