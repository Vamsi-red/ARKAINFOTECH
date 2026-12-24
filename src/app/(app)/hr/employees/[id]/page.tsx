import type { Metadata } from "next";
import { requireHr } from "@/lib/auth";
import Employee from "@/app/(app)/_content/hr/Employee";

export const metadata: Metadata = { title: "Employee" };

export default async function HrEmployee({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { isAdmin } = await requireHr();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  return <Employee id={id} sp={sp} base="/hr/employees" isAdmin={isAdmin} />;
}
