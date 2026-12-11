import { Testimonials } from "@/app/(app)/_content/Testimonials";
export { metadata } from "@/app/(app)/_content/Testimonials";

export default function Page({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  return <Testimonials base="/manager" searchParams={searchParams} />;
}
