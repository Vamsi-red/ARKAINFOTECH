import type { Metadata } from "next";
import { getContent } from "@/lib/content";
import Legal from "@/components/site/Legal";

export const metadata: Metadata = { title: "Privacy Policy" };

export default async function Privacy() {
  const { privacy, brand } = await getContent();
  return <Legal title="Privacy Policy" lede={`How ${brand.legal_name} collects and uses your information.`} items={privacy} foot={["Questions?", "Explore courses or reach out directly."]} />;
}
