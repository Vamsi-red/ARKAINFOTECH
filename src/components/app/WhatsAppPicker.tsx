"use client";
import { useState } from "react";
import { fillTemplate, waLink, type TemplateVars } from "@/lib/templates";

export type Tpl = { id: string; name: string; body: string };

// Pick a saved message, preview it filled in, open WhatsApp with it ready to send.
export default function WhatsAppPicker({ phone, vars, templates, preferred, compact, onOpen }: {
  phone: string; vars: TemplateVars; templates: Tpl[]; preferred?: string; compact?: boolean; onOpen?: () => void;
}) {
  const start = templates.find((t) => t.name === preferred) ?? templates[0];
  const [id, setId] = useState(start?.id ?? "");
  const [text, setText] = useState(start ? fillTemplate(start.body, vars) : "");
  const pick = (v: string) => { setId(v); const t = templates.find((x) => x.id === v); setText(t ? fillTemplate(t.body, vars) : ""); };
  const open = <a className="btn whitespace-nowrap" href={waLink(phone, text)} target="_blank" rel="noopener" onClick={onOpen}>WhatsApp</a>;
  if (compact) return (
    <div className="flex items-center gap-2">
      <select className="input !h-9 max-w-44 !py-1 text-sm" value={id} onChange={(e) => pick(e.target.value)} aria-label="Message">{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}<option value="">Blank message</option></select>
      {open}
    </div>
  );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <select className="input max-w-xs" value={id} onChange={(e) => pick(e.target.value)} aria-label="Message template">{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}<option value="">Blank message</option></select>
        {open}
      </div>
      <textarea className="input min-h-24 text-sm" value={text} onChange={(e) => setText(e.target.value)} aria-label="Message (you can edit before sending)" />
    </div>
  );
}
