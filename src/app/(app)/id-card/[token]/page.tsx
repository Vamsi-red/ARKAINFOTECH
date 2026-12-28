import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getContent } from "@/lib/content";
import { readSigned } from "@/lib/signed";
import { idCard } from "@/lib/id-card";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Verify a student ID card", robots: { index: false } };

// Public on purpose: the QR on a student's ID card opens this to show they're enrolled right now. The link is signed.
export default async function VerifyIdCard({ params }: { params: Promise<{ token: string }> }) {
  const id = readSigned("id-card", decodeURIComponent((await params).token));
  const card = id && /^[0-9a-f-]{36}$/.test(id) ? await idCard(id) : null;
  if (!card) notFound();
  const { brand } = await getContent(), ok = card.validUntil !== undefined;
  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="card text-center">
        <img src="/assets/arka-logo.png" alt="Arka Infotech" className="mx-auto h-9 w-auto" />
        <p className={`pill mt-5 ${ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{ok ? `✓ Current student of ${brand.legal_name}` : "Not enrolled at the moment"}</p>
        {card.photo ? <img src={card.photo} alt="" className="mx-auto mt-5 h-32 w-24 rounded-lg object-cover ring-1 ring-line" /> : null}
        <h1 className="mt-4 text-2xl font-bold text-navy">{card.name}</h1>
        <p className="font-mono font-semibold tracking-wider text-slate-600">{card.code}</p>
        {ok ? <><ul className="mt-3 space-y-1 text-sm text-slate-600">{card.courses.map((c) => <li key={c}>{c}</li>)}</ul>
          <p className="muted mt-3 text-sm">{card.validUntil ? `Valid until ${dayLabel(card.validUntil)}` : "Valid while enrolled"}</p></> : null}
      </div>
    </div>
  );
}
