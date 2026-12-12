import { Brochures } from "@/app/(app)/_content/Brochures";
export { metadata } from "@/app/(app)/_content/Brochures";

export default function Page({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  return <Brochures base="/manager" searchParams={searchParams} />;
}
