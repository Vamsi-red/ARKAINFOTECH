import type { Metadata } from "next";
import { requireHr } from "@/lib/auth";
import { PageTitle } from "@/components/app/ui";
import HrReport from "@/app/(app)/_content/hr/HrReport";

export const metadata: Metadata = { title: "HR reports" };

export default async function Reports({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  await requireHr();
  const { m } = await searchParams;
  return <><PageTitle title="Reports" sub="Headcount, joiners and leavers, payroll cost, hiring, exits and each person's performance." /><HrReport month={m} base="/hr/reports?" csv="/hr/reports/export" /></>;
}
