import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import Thread from "@/app/(app)/_content/support/Thread";

export const metadata: Metadata = { title: "Support ticket" };

export default async function Ticket({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ profile }, { id }, sp] = await Promise.all([requireAdmin(), params, searchParams]);
  return <Thread id={id} viewer={profile.id} as="admin" sp={sp} />;
}
