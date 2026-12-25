import type { Metadata } from "next";
import { requireOps } from "@/lib/auth";
import { DeptWorkspace } from "@/app/(app)/_content/DeptWorkspace";

export const metadata: Metadata = { title: "Department" };

export default async function Department({ params }: { params: Promise<{ id: string }> }) {
  await requireOps();
  const { id } = await params;
  return <DeptWorkspace id={id} back={`/operations/departments/${id}`} ops work="/operations/work" />;
}
