import type { Metadata } from "next";
import MyHr from "@/app/(app)/_content/hr/MyHr";

export const metadata: Metadata = { title: "My HR" };

export default async function Me({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  return <MyHr sp={await searchParams} />;
}
