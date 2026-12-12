"use client";
import { useRef } from "react";
import LeadForm from "./LeadForm";

// "Download brochure" → pop-up asking for details → brochure link. The PDF address never appears in the page.
export default function BrochureButton({ courseId, courseTitle, hasSample, className = "btn ghost" }: { courseId: string; courseTitle: string; hasSample: boolean; className?: string }) {
  const dlg = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => dlg.current?.showModal()}>⬇ Download brochure</button>
      <dialog ref={dlg} className="brochure-dlg" aria-label={`${courseTitle} brochure`} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
        <div className="brochure-box">
          <button type="button" className="brochure-x" aria-label="Close" onClick={() => dlg.current?.close()}>✕</button>
          <p className="eyebrow">Free brochure</p>
          <h3>{courseTitle}</h3>
          <p className="lede" style={{ marginBottom: 16 }}>Tell us a little about you and the brochure is yours.</p>
          <LeadForm courseId={courseId} hasSample={hasSample} />
        </div>
      </dialog>
    </>
  );
}
