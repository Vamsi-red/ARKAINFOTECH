import { Content } from "@/app/(app)/_content/Content";
export { metadata } from "@/app/(app)/_content/Content";

export default function Page({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  return <Content base="/manager" searchParams={searchParams} />;
}
