import type { Metadata } from "next";
import MyWork from "@/app/(app)/_content/work/MyWork";

export const metadata: Metadata = { title: "My Work" };

export default async function Work({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  return <MyWork sp={await searchParams} />;
}
