import type { Metadata } from "next";
import { requireBatchArea } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageTitle } from "@/components/app/ui";
import Academics from "@/app/(app)/admin/reports/Academics";

export const metadata: Metadata = { title: "Reports" };
const RANGES = [["30", "30 days"], ["90", "90 days"], ["365", "12 months"]] as const;
const daysBack = (n: number) => new Date(Date.now() - n * 864e5).toISOString();

// A trainer's own batches: students, classes held, attendance, assignments, tests, certificates, at risk, and their class attendance.
export default async function TrainerReports({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const { user } = await requireBatchArea("/trainer");
  const q = (await searchParams).d ?? "", d = RANGES.some(([k]) => k === q) ? q : "90";
  const from = daysBack(Number(d));
  return (
    <>
      <PageTitle title="Reports" sub="Your batches: how students are doing, and your classes.">
        <nav className="flex rounded-lg bg-white p-1 ring-1 ring-line" aria-label="Period">{RANGES.map(([k, t]) => (
          <a key={k} href={`?d=${k}`} className={`rounded-md px-3 py-1.5 text-sm font-semibold ${k === d ? "bg-brand text-white" : "text-slate-600"}`}>{t}</a>))}</nav>
      </PageTitle>
      <Academics sb={await createClient()} from={from} trainer={user.id} />
    </>
  );
}
