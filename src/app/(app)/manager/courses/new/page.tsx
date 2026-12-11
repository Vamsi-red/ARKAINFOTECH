import { NewCourse } from "@/app/(app)/_content/NewCourse";
export { metadata } from "@/app/(app)/_content/NewCourse";

export default function Page({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return <NewCourse base="/manager" searchParams={searchParams} />;
}
