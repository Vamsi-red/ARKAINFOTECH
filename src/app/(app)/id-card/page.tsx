import type { Metadata } from "next";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { getSession } from "@/lib/auth";
import { getContent } from "@/lib/content";
import { siteUrl } from "@/lib/email";
import { signId } from "@/lib/signed";
import { idCard } from "@/lib/id-card";
import { dayLabel } from "@/lib/periods";
import PrintButton, { BackButton } from "@/app/(app)/receipt/[id]/PrintButton";

export const metadata: Metadata = { title: "Student ID card", robots: { index: false } };

// The student's ID card, printed at card size (85.6 × 54 mm). The QR opens a page that confirms they're enrolled.
export default async function IdCard() {
  const { user, profile } = await getSession();
  if (!user || !profile) redirect("/login?next=/id-card");
  const [card, { brand, contact }] = await Promise.all([idCard(profile.id), getContent()]);
  if (!card?.courses.length) return (
    <div className="mx-auto max-w-xl px-4 py-16"><div className="card"><h1 className="h1">Student ID card</h1>
      <p className="mt-2 text-slate-600">Your ID card appears here once you&apos;re enrolled in a course with access open.</p>
      <a className="btn mt-5" href="/portal">Back to the portal</a></div></div>
  );
  const url = `${siteUrl()}/id-card/${signId("id-card", profile.id)}`;
  const qr = await QRCode.toString(url, { type: "svg", margin: 0, color: { dark: "#0b1f73", light: "#0000" } });
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 print:p-0">
      <style>{"@page{size:A4;margin:15mm}@media print{html,body{background:#fff}}@media screen{.idc{zoom:1.6}}.idc{-webkit-print-color-adjust:exact;print-color-adjust:exact}"}</style>
      <div className="mb-6 flex justify-between print:hidden"><BackButton /><PrintButton label="Print or save PDF" /></div>
      <article className="idc mx-auto flex h-[54mm] w-[85.6mm] flex-col overflow-hidden rounded-[3mm] bg-white text-navy ring-1 ring-slate-300">
        <header className="flex items-center justify-between px-[3.5mm] pt-[2.5mm]"><img src="/assets/arka-logo.png" alt="Arka Infotech" className="h-[3.5mm] w-auto" />
          <span className="text-[2.2mm] font-bold uppercase tracking-[.2em] text-slate-500">Student ID</span></header>
        <div className="flex flex-1 gap-[3mm] px-[3.5mm] pt-[2mm]">
          {card.photo ? <img src={card.photo} alt="" className="h-[26mm] w-[20mm] shrink-0 rounded-[1mm] object-cover ring-1 ring-slate-200" />
            : <div className="flex h-[26mm] w-[20mm] shrink-0 items-center justify-center rounded-[1mm] bg-mist text-center text-[2mm] text-slate-400">Photo</div>}
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[3.6mm] font-bold">{card.name}</p>
            <p className="mt-[.6mm] font-mono text-[2.8mm] font-semibold tracking-wider">{card.code}</p>
            {card.courses.slice(0, 2).map((c) => <p key={c} className="mt-[.8mm] truncate text-[2.3mm] text-slate-600">{c}</p>)}
            <p className="mt-[1.2mm] text-[2.2mm] text-slate-500">{card.validUntil ? `Valid until ${dayLabel(card.validUntil)}` : "Valid while enrolled"}</p>
          </div>
          <div className="flex shrink-0 flex-col items-center self-end pb-[1mm]"><div className="h-[14mm] w-[14mm]" dangerouslySetInnerHTML={{ __html: qr }} /><span className="text-[1.6mm] text-slate-500">Scan to verify</span></div>
        </div>
        <footer className="mt-[1.5mm] flex justify-between bg-navy px-[3.5mm] py-[1.2mm] text-[2mm] text-white"><span>{brand.legal_name}</span><span>{contact.phone || siteUrl().replace(/^https?:\/\//, "")}</span></footer>
      </article>
      <p className="muted mt-8 text-center text-sm print:hidden">{card.photo ? "Print it on card or thick paper and cut along the edge." : <>No photo yet: add a passport photo under Documents on <a className="underline" href="/portal/profile">your profile</a>, then come back.</>}</p>
    </div>
  );
}
