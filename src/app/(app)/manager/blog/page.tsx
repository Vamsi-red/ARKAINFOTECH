import { Posts } from "@/app/(app)/_content/Posts";
export { metadata } from "@/app/(app)/_content/Posts";

export default function Page({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  return <Posts base="/manager" searchParams={searchParams} />;
}
