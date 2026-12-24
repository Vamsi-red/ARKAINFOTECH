import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import Employee from "@/app/(app)/_content/hr/Employee";

export const metadata: Metadata = { title: "Employee" };

export default async function AdminEmployee({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  return <Employee id={id} sp={sp} base="/admin/team" isAdmin />;
}
