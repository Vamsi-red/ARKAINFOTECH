import Leads from "@/app/(app)/_content/leads/List";
export { metadata } from "@/app/(app)/_content/leads/List";

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <Leads base="/counsellor" searchParams={searchParams} />;
}
