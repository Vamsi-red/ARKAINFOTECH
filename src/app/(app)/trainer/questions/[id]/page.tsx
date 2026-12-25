import type { Metadata } from "next";
import { requireBatchArea } from "@/lib/auth";
import Thread from "@/app/(app)/_content/support/Thread";

export const metadata: Metadata = { title: "Question" };

// A student's question to this trainer (the thread checks it was sent to one of their batches).
export default async function Question({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ profile }, { id }, sp] = await Promise.all([requireBatchArea("/trainer"), params, searchParams]);
  return <Thread id={id} viewer={profile.id} as="trainer" sp={sp} />;
}
