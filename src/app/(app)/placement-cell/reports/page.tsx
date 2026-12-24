import type { Metadata } from "next";
import { requirePlacement } from "@/lib/auth";
import { PageTitle } from "@/components/app/ui";
import PlacementReport from "@/app/(app)/_content/placements/Report";

export const metadata: Metadata = { title: "Placement reports" };

export default async function Reports() {
  await requirePlacement();
  return <><PageTitle title="Reports" sub="Placement rate, packages, courses, companies and the last 12 months." /><PlacementReport csv="/placement-cell/reports/export" /></>;
}
