import { Search } from "@/app/(app)/_content/Search";
export { metadata } from "@/app/(app)/_content/Search";

export default function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  return <Search base="/placement-cell" searchParams={searchParams} />;
}
