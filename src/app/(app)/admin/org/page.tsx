import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import OrgChart from "@/app/(app)/_content/sales/OrgChart";

export const metadata: Metadata = { title: "Org chart" };

export default async function AdminOrg() {
  await requireAdmin();
  return <OrgChart tree={null} />;
}
