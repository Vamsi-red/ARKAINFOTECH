import { Batches } from "@/app/(app)/_content/Batches";
export { metadata } from "@/app/(app)/_content/Batches";

export default function Page({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; show?: string }> }) {
  return <Batches base="/manager" searchParams={searchParams} />;
}
