import type { Metadata } from "next";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { createAdminClient } from "@/lib/supabase/admin";
import { getContent } from "@/lib/content";
import { siteUrl } from "@/lib/email";
import PrintButton from "@/app/(app)/receipt/[id]/PrintButton";

type P = { params: Promise<{ code: string }> };
const clean = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);

// Public on purpose: anyone who scans the QR or opens the link can verify it.
async function find(code: string) {
  if (code.length !== 10) return null;
  const { data } = await createAdminClient().from("enrolments").select("completed_at, certificate_code, profiles(full_name), courses(title, duration), batches(name)")
    .eq("certificate_code", code).eq("status", "active").not("completed_at", "is", null).maybeSingle();
  return data;
}

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const c = await find(clean((await params).code));
  return { title: c ? `${c.profiles?.full_name} · ${c.courses?.title} certificate` : "Certificate", robots: { index: false } };
}

export default async function Certificate({ params }: P) {
  const code = clean((await params).code);
  const c = await find(code);
  if (!c) notFound();
  const { brand, contact } = await getContent();
  const url = `${siteUrl()}/certificate/${code}`;
  const qr = await QRCode.toString(url, { type: "svg", margin: 0, color: { dark: "#0b1f73", light: "#0000" } });
  const date = new Date(c.completed_at!).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 print:p-0">
      <div className="mb-4 flex items-center justify-between gap-3 print:hidden">
        <p className="pill bg-emerald-50 text-emerald-700">✓ Verified by {brand.legal_name}</p><PrintButton />
      </div>
      <article className="relative overflow-hidden rounded-2xl border-[10px] border-double border-navy bg-white px-8 py-12 text-center shadow-sm sm:px-16 print:shadow-none">
        <img src="/assets/arka-logo.png" alt="ARKA" className="mx-auto h-10 w-auto" />
        <p className="mt-8 text-xs font-semibold uppercase tracking-[.3em] text-slate-500">Certificate of completion</p>
        <p className="mt-6 text-slate-600">This is to certify that</p>
        <h1 className="mt-2 font-serif text-4xl font-bold text-navy sm:text-5xl">{c.profiles?.full_name}</h1>
        <p className="mx-auto mt-4 max-w-xl text-slate-600">has successfully completed the course</p>
        <p className="mt-2 text-2xl font-bold text-navy">{c.courses?.title}</p>
        <p className="mt-1 text-sm text-slate-500">{[c.courses?.duration, c.batches?.name].filter(Boolean).join(" · ")}</p>
        <div className="mt-12 flex flex-wrap items-end justify-between gap-6 text-left">
          <div><p className="text-sm text-slate-500">Completed on</p><p className="font-semibold">{date}</p>
            <p className="mt-3 text-sm text-slate-500">Certificate ID</p><p className="font-mono font-semibold tracking-wider">{code}</p></div>
          <div className="text-center"><div className="mx-auto h-24 w-24" dangerouslySetInnerHTML={{ __html: qr }} /><p className="mt-1 text-[10px] text-slate-500">Scan to verify</p></div>
          <div className="text-right"><p className="border-t border-slate-400 pt-1 font-semibold">{brand.legal_name}</p>{contact.location ? <p className="text-sm text-slate-500">{contact.location}</p> : null}</div>
        </div>
      </article>
      <p className="mt-4 break-all text-center text-xs text-slate-500 print:hidden">Share this link on LinkedIn or your résumé: {url}</p>
    </div>
  );
}
