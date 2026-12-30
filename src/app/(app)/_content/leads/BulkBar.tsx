"use client";
import { useEffect, useState } from "react";
import { LOST_REASONS } from "@/lib/lost";
import { STAGES, STAGE_LABEL } from "@/lib/stages";

const boxes = (f: HTMLFormElement) => [...f.elements].filter((e): e is HTMLInputElement => e instanceof HTMLInputElement && e.name === "ids");

// Sticky bar for the leads list and board: shows when leads are ticked, runs one action on all of them.
export default function BulkBar({ formId, admins, templates, isAdmin }: { formId: string; admins: { id: string; name: string }[]; templates: { id: string; name: string }[]; isAdmin: boolean }) {
  const [n, setN] = useState(0);
  const [op, setOp] = useState("stage");
  const [stage, setStage] = useState("new");
  const [why, setWhy] = useState("");
  useEffect(() => {
    const f = document.getElementById(formId) as HTMLFormElement | null;
    if (!f) return;
    // form.elements also includes boxes outside the form tag that point at it with form="…" (the board's cards)
    const count = () => setN(boxes(f).filter((c) => c.checked).length);
    document.addEventListener("change", count);
    return () => document.removeEventListener("change", count);
  }, [formId]);
  const toggleAll = (on: boolean) => {
    const f = document.getElementById(formId) as HTMLFormElement;
    boxes(f).forEach((c) => { c.checked = on; });
    document.dispatchEvent(new Event("change"));
  };
  return (
    <>
      <div className="mb-3 flex items-center gap-3 text-sm">
        <button type="button" className="underline" onClick={() => toggleAll(true)}>Select all</button>
        {n ? <button type="button" className="underline" onClick={() => toggleAll(false)}>Clear selection</button> : null}
        <span className="text-slate-500">Tick leads to act on several at once.</span>
      </div>
      {n ? (
        <div className="fixed inset-x-3 bottom-[calc(var(--tabbar,0px)+12px)] z-30 flex flex-wrap items-center gap-2 rounded-2xl bg-navy p-3 text-sm text-white shadow-2xl lg:left-[266px]">
          <b className="px-1">{n} selected</b>
          <select form={formId} name="op" value={op} onChange={(e) => setOp(e.target.value)} className="input !h-10 max-w-48 text-navy" aria-label="Action">
            <option value="stage">Change stage</option><option value="owner">Assign owner</option><option value="followup">Set follow-up date</option>
            <option value="whatsapp">WhatsApp one by one</option>{isAdmin ? <><option value="export">Export to CSV</option><option value="delete">Delete</option></> : null}
          </select>
          {op === "stage" ? <select form={formId} name="stage" value={stage} onChange={(e) => setStage(e.target.value)} className="input !h-10 max-w-40 text-navy" aria-label="Stage">{STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}</select> : null}
          {op === "stage" && stage === "closed" ? <select form={formId} name="lost_reason" required value={why} onChange={(e) => setWhy(e.target.value)} className="input !h-10 max-w-56 text-navy" aria-label="Why lost"><option value="" disabled>Why lost?</option>{(Object.entries(LOST_REASONS) as [string, string][]).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select> : null}
          {op === "stage" && stage === "closed" && why === "other" ? <input form={formId} name="lost_note" required maxLength={200} placeholder="Type the reason" className="input !h-10 max-w-64 text-navy" aria-label="Your own reason" /> : null}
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
