import { BatchHub } from "@/app/(app)/_content/BatchHub";
export { metadata } from "@/app/(app)/_content/BatchHub";

export default function Page(props: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; tab?: string }> }) {
  return <BatchHub base="/trainer" {...props} />;
}
