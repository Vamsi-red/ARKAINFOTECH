import { EditPost } from "@/app/(app)/_content/EditPost";
export { metadata } from "@/app/(app)/_content/EditPost";

export default function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  return <EditPost base="/manager" params={params} searchParams={searchParams} />;
}
