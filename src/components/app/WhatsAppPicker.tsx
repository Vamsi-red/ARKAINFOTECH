"use client";
import { useState } from "react";
import { fillTemplate, smsLink, waLink, type TemplateVars } from "@/lib/templates";

export type Tpl = { id: string; name: string; body: string; subject?: string | null };
// Sending as an email (lead page): the server action and the hidden fields it needs. The address comes from the lead on the server.
export type EmailSend = { to: string; action: (form: FormData) => void | Promise<void>; fields: Record<string, string> };

// Pick a saved message, preview it filled in, then open WhatsApp or the phone's SMS app with it, or email it from Arka's address.
export default function WhatsAppPicker({ phone, vars, templates, preferred, compact, onOpen, email }: {
  phone: string; vars: TemplateVars; templates: Tpl[]; preferred?: string; compact?: boolean; onOpen?: () => void; email?: EmailSend;
}) {
  const start = templates.find((t) => t.name === preferred) ?? templates[0];
  const [id, setId] = useState(start?.id ?? "");
  const [text, setText] = useState(start ? fillTemplate(start.body, vars) : "");
  const [subject, setSubject] = useState(start ? fillTemplate(start.subject || start.name, vars) : "");
  const pick = (v: string) => { setId(v); const t = templates.find((x) => x.id === v); setText(t ? fillTemplate(t.body, vars) : ""); setSubject(t ? fillTemplate(t.subject || t.name, vars) : ""); };
  const open = <a className="btn whitespace-nowrap" href={waLink(phone, text)} target="_blank" rel="noopener" onClick={onOpen}>WhatsApp</a>;
  if (compact) return (
    <div className="flex items-center gap-2">
      <select className="input !h-9 max-w-44 !py-1 text-sm" value={id} onChange={(e) => pick(e.target.value)} aria-label="Message">{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}<option value="">Blank message</option></select>
      {open}
    </div>
  );
  const body = (
    <>
      <select className="input max-w-xs" value={id} onChange={(e) => pick(e.target.value)} aria-label="Message template">{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}<option value="">Blank message</option></select>
      {email ? <label className="block"><span className="label">Email subject</span><input className="input" name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={150} /></label> : null}
      <textarea className="input min-h-24 text-sm" name="body" value={text} onChange={(e) => setText(e.target.value)} aria-label="Message (you can edit before sending)" />
      <div className="flex flex-wrap items-center gap-2">
        {open}
        <a className="btn-ghost whitespace-nowrap" href={smsLink(phone, text)} onClick={onOpen}>SMS</a>
        {email ? <button className="btn-ghost whitespace-nowrap" disabled={!subject.trim() || !text.trim()}>Email {email.to}</button> : null}
      </div>
    </>
  );
  return email
    ? <form action={email.action} className="space-y-2">{Object.entries(email.fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}{body}</form>
    : <div className="space-y-2">{body}</div>;
}
