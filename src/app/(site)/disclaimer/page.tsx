import type { Metadata } from "next";
import { getContent } from "@/lib/content";
import Legal from "@/components/site/Legal";

export const metadata: Metadata = { title: "Disclaimer" };

export default async function Disclaimer() {
  const { disclaimer, brand } = await getContent();
  return <Legal title="Disclaimer" lede={`Important information regarding courses, internships, and offers at ${brand.legal_name}.`} items={disclaimer} foot={["Need clarity?", "Confirm active fees and batch terms before enrolling."]} />;
}
