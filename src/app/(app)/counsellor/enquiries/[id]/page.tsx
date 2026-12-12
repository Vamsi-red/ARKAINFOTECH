import Lead from "@/app/(app)/_content/leads/Detail";
export { metadata } from "@/app/(app)/_content/leads/Detail";

export default function Page(props: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  return <Lead base="/counsellor" {...props} />;
}
