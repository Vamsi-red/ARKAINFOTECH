import { CoursesList } from "@/app/(app)/_content/CoursesList";
export { metadata } from "@/app/(app)/_content/CoursesList";

export default function Page({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  return <CoursesList base="/manager" searchParams={searchParams} />;
}
