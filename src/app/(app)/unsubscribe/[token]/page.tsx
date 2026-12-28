import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readSigned } from "@/lib/signed";
import { unsubscribe } from "@/app/actions/unsubscribe";

export const metadata: Metadata = { title: "Unsubscribe", robots: { index: false } };

// A button, not an instant unsubscribe: email scanners open links automatically.
export default async function Unsubscribe({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ done?: string }> }) {
  const token = decodeURIComponent((await params).token);
  const email = readSigned("unsub", token);
  if (!email) notFound();
  const done = (await searchParams).done;
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <img src="/assets/arka-logo.png" alt="Arka Infotech" className="mx-auto mb-8 h-8 w-auto" />
      {done ? <div className="card"><h1 className="h1">You&apos;re unsubscribed</h1><p className="muted mt-2">{email} won&apos;t get Arka updates any more. You&apos;ll still get receipts and messages about courses you&apos;re enrolled in.</p></div>
        : <form action={unsubscribe} className="card space-y-4"><input type="hidden" name="token" value={token} /><h1 className="h1">Unsubscribe?</h1><p className="muted">Stop Arka Infotech updates to {email}.</p><button className="btn w-full">Unsubscribe</button></form>}
    </div>
  );
}
