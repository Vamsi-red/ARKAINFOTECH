import { Trainers } from "@/app/(app)/_content/Trainers";
export { metadata } from "@/app/(app)/_content/Trainers";

export default function Page({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  return <Trainers base="/manager" searchParams={searchParams} />;
}
