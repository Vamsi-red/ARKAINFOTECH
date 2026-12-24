import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { myTree, requireLeads } from "@/lib/auth";
import SalesReport from "@/app/(app)/_content/sales/Report";

export const metadata: Metadata = { title: "Team" };

export default async function Team({ searchParams }: { searchParams: Promise<{ period?: string; month?: string; ok?: string; error?: string }> }) {
  const { isLead } = await requireLeads("/sales");
  if (!isLead) redirect("/sales");
  return <SalesReport admin={false} sp={await searchParams} tree={await myTree(false)} />;
}
