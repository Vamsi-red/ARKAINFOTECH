"use client";
import { useState } from "react";
import WhatsAppPicker, { type Tpl } from "@/components/app/WhatsAppPicker";
import { moveLead } from "@/app/actions/leads";
import type { TemplateVars } from "@/lib/templates";

// One lead in the WhatsApp queue: opening WhatsApp marks a "new" lead as contacted.
export default function QueueRow({ id, name, phone, course, status, vars, templates, preferred, base }: {
  base: string; id: string; name: string; phone: string; course: string; status: string; vars: TemplateVars; templates: Tpl[]; preferred?: string;
}) {
  const [sent, setSent] = useState(false);
  return (
    <li className={`card flex flex-wrap items-center justify-between gap-3 ${sent ? "opacity-60" : ""}`}>
      <div><a className="font-semibold text-navy hover:underline" href={`${base}/enquiries/${id}`}>{name}</a>
        <p className="text-sm text-slate-500">{phone} · {course || "General"} · {sent && status === "new" ? "contacted" : status}</p></div>
      <div className="flex items-center gap-3">
        {sent ? <span className="pill bg-emerald-50 text-emerald-700">Opened ✓</span> : null}
        <WhatsAppPicker compact phone={phone} vars={vars} templates={templates} preferred={preferred}
          onOpen={() => { setSent(true); if (status === "new") void moveLead(id, "contacted"); }} />
      </div>
    </li>
  );
}
