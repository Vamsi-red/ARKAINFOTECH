"use client";
import { useEffect, useState } from "react";

// Sticky bar for the leads list: shows when leads are ticked, runs one action on all of them.
export default function BulkBar({ formId, admins, templates }: { formId: string; admins: { id: string; name: string }[]; templates: { id: string; name: string }[] }) {
  const [n, setN] = useState(0);
  const [op, setOp] = useState("stage");
  useEffect(() => {
    const f = document.getElementById(formId) as HTMLFormElement | null;
    if (!f) return;
    const count = () => setN(f.querySelectorAll<HTMLInputElement>('input[name="ids"]:checked').length);
    f.addEventListener("change", count);
    return () => f.removeEventListener("change", count);
  }, [formId]);
  const toggleAll = (on: boolean) => {
    const f = document.getElementById(formId) as HTMLFormElement;
    f.querySelectorAll<HTMLInputElement>('input[name="ids"]').forEach((c) => { c.checked = on; });
    f.dispatchEvent(new Event("change"));
  };
  return (
    <>
      <div className="mb-3 flex items-center gap-3 text-sm">
        <button type="button" className="underline" onClick={() => toggleAll(true)}>Select all</button>
        {n ? <button type="button" className="underline" onClick={() => toggleAll(false)}>Clear selection</button> : null}
        <span className="text-slate-500">Tick leads to act on several at once.</span>
      </div>
      {n ? (
        <div className="fixed inset-x-3 bottom-3 z-30 flex flex-wrap items-center gap-2 rounded-2xl bg-navy p-3 text-sm text-white shadow-2xl lg:left-[266px]">
          <b className="px-1">{n} selected</b>
          <select form={formId} name="op" value={op} onChange={(e) => setOp(e.target.value)} className="input !h-10 max-w-48 text-navy" aria-label="Action">
            <option value="stage">Change stage</option><option value="owner">Assign owner</option><option value="followup">Set follow-up date</option>
            <option value="whatsapp">WhatsApp one by one</option><option value="export">Export to CSV</option><option value="delete">Delete</option>
          </select>
          {op === "stage" ? <select form={formId} name="stage" className="input !h-10 max-w-40 text-navy" aria-label="Stage">{["new", "contacted", "interested", "enrolled", "closed"].map((s) => <option key={s}>{s}</option>)}</select> : null}
          {op === "owner" ? <select form={formId} name="owner" className="input !h-10 max-w-48 text-navy" aria-label="Owner"><option value="">Nobody</option>{admins.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select> : null}
          {op === "followup" ? <input form={formId} name="follow_up" type="date" className="input !h-10 max-w-44 text-navy" aria-label="Follow-up date" /> : null}
          {op === "whatsapp" ? <select form={formId} name="template" className="input !h-10 max-w-48 text-navy" aria-label="Message">{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select> : null}
          <button form={formId} className="rounded-lg bg-white px-4 py-2 font-semibold text-navy"
            onClick={(e) => { if (op === "delete" && !confirm(`Delete ${n} lead${n === 1 ? "" : "s"} permanently?`)) e.preventDefault(); }}>Apply</button>
        </div>
      ) : null}
    </>
  );
}
