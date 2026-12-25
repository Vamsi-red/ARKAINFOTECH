import type { Metadata } from "next";
import { requireOps } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import Departments from "@/app/(app)/admin/reports/Departments";
import { PageTitle } from "@/components/app/ui";

export const metadata: Metadata = { title: "Departments" };

// Each department's month (attendance, leave, tasks, daily reports, per person); a department's name opens its page.
export default async function DeptPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  await requireOps();
  const { m } = await searchParams;
  return (
    <>
      <PageTitle title="Departments" sub="Each department's month, person by person. Open a department for its people today, projects, documents, purchases and issues." />
      <Departments sb={createAdminClient()} month={m} base="/operations/departments" ops />
    </>
  );
}
