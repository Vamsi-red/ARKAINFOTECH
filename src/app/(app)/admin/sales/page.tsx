import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import SalesReport from "@/app/(app)/_content/sales/Report";

export const metadata: Metadata = { title: "Sales team" };

export default async function AdminSales({ searchParams }: { searchParams: Promise<{ period?: string; month?: string; ok?: string; error?: string }> }) {
  await requireAdmin();
  return <SalesReport admin sp={await searchParams} />;
}
