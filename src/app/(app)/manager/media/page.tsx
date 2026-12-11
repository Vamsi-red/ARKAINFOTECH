import { Media } from "@/app/(app)/_content/Media";
export { metadata } from "@/app/(app)/_content/Media";

export default function Page({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  return <Media base="/manager" searchParams={searchParams} />;
}
