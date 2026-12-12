import Queue from "@/app/(app)/_content/leads/Queue";
export { metadata } from "@/app/(app)/_content/leads/Queue";

export default function Page({ searchParams }: { searchParams: Promise<{ ids?: string; t?: string }> }) {
  return <Queue base="/counsellor" searchParams={searchParams} />;
}
