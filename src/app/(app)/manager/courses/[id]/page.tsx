import { EditCourse } from "@/app/(app)/_content/EditCourse";
export { metadata } from "@/app/(app)/_content/EditCourse";

export default function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  return <EditCourse base="/manager" params={params} searchParams={searchParams} />;
}
