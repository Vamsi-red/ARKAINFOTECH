"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Uploader from "@/components/app/Uploader";
import { setBrochure } from "@/app/actions/admin";

// One course's brochure. Saves itself the moment the upload finishes (no Save button, no page reload),
// so several brochures can upload at once without losing any.
export default function BrochureRow({ id, current }: { id: string; current: string | null }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const save = (pdf: string | null) => start(async () => { const r = await setBrochure(id, pdf); setMsg(r); if (r.ok) router.refresh(); });
  return (
    <div className="space-y-2">
      <Uploader bucket="public-media" folder="brochures" name="pdf" accept="application/pdf" label={current ? "Replace PDF (saves automatically)" : "Upload PDF (saves automatically)"} onUploaded={save} />
      {pending ? <p className="text-xs text-slate-500" role="status">Saving…</p> : msg?.ok ? <p className="text-xs font-semibold text-emerald-700" role="status">✓ {msg.ok}</p> : msg?.error ? <p className="text-xs text-red-700" role="alert">{msg.error}</p> : null}
      {current ? <button type="button" className="text-xs text-red-600 underline" disabled={pending} onClick={() => { if (confirm("Remove this brochure? Visitors will get the auto-generated syllabus page instead.")) save(null); }}>Remove brochure</button> : null}
    </div>
  );
}
