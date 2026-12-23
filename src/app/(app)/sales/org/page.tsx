import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { myTree, requireLeads } from "@/lib/auth";
import OrgChart from "@/app/(app)/_content/sales/OrgChart";

export const metadata: Metadata = { title: "Org chart" };

// Team Leader and up: everyone below them. BDAs have no one under them, so they go back to their dashboard.
export default async function SalesOrg() {
  const { profile, isLead } = await requireLeads("/sales");
  if (!isLead) redirect("/sales");
  return <OrgChart tree={await myTree(false)} viewer={profile.id} />;
}
