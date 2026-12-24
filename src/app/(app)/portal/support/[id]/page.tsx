import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import Thread from "@/app/(app)/_content/support/Thread";

export const metadata: Metadata = { title: "Support" };

export default async function Ticket({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { profile } = await requireStudent(`/portal/support/${id}`);
  return <Thread id={id} viewer={profile.id} admin={false} sp={sp} />;
}
