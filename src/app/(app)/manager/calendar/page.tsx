import { Calendar } from "@/app/(app)/_content/Calendar";
export { metadata } from "@/app/(app)/_content/Calendar";

export default function Page({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  return <Calendar base="/manager" searchParams={searchParams} />;
}
