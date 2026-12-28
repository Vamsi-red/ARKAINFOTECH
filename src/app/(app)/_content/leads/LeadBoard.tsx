"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { moveLead } from "@/app/actions/leads";
import { LOST_REASONS, type LostReason } from "@/lib/lost";
import { STAGES, STAGE_LABEL } from "@/lib/stages";
import { dayLabel } from "@/lib/periods";

export type BoardLead = { id: string; name: string; phone: string; course: string | null; status: string; owner: string | null; follow: string | null; overdue: boolean; channel: string | null; age: string; hot: boolean; lost: string | null; score?: "Hot" | "Warm" | "Cold"; high?: boolean };
const COLS = STAGES.map((s) => [s, STAGE_LABEL[s]] as [string, string]);
const TONE: Record<string, string> = { new: "border-t-blue-500", contacted: "border-t-indigo-500", interested: "border-t-violet-500", counselling: "border-t-purple-500", follow_up: "border-t-amber-500", payment_pending: "border-t-orange-500", enrolled: "border-t-emerald-500", closed: "border-t-slate-400" };

// Drag cards between stages (or use the stage menu on touch screens). Marking a lead Lost asks why. Wide screens scroll sideways.
export default function LeadBoard({ leads, base }: { leads: BoardLead[]; base: string }) {
  const router = useRouter();
  const [items, setItems] = useState(leads);
  const [over, setOver] = useState<string | null>(null);
  const [closing, setClosing] = useState<BoardLead | null>(null);
  const [, start] = useTransition();
  const [other, setOther] = useState<string | null>(null); // typing a custom reason
  function move(id: string, status: string, reason?: LostReason, note?: string) {
    if (status === "closed" && !reason) { const l = items.find((x) => x.id === id); if (l && l.status !== "closed") { setClosing(l); setOther(null); } return; }
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, status, lost: status === "closed" ? (note || (reason ? LOST_REASONS[reason] : x.lost)) : null } : x)));
    start(async () => { await moveLead(id, status, reason, note); router.refresh(); });
  }
  return (
    <>
      <div className="grid gap-4 overflow-x-auto pb-4 lg:auto-cols-[15rem] lg:grid-flow-col" style={{ minWidth: 0 }}>
        {COLS.map(([key, label]) => {
          const col = items.filter((x) => x.status === key);
          return (
            <section key={key} aria-label={label}
              onDragOver={(e) => { e.preventDefault(); setOver(key); }} onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/plain"); if (id) move(id, key); }}
              className={`min-h-40 rounded-2xl border-t-4 bg-white/60 p-3 ring-1 ring-line transition ${TONE[key]} ${over === key ? "bg-brand/5 ring-brand" : ""}`}>
              <h2 className="mb-3 flex items-center justify-between px-1 text-sm font-bold text-navy">{label}<span className="pill bg-mist text-slate-600">{col.length}</span></h2>
              <div className="space-y-2">
                {col.map((l) => (
                  <article key={l.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", l.id)}
                    className="cursor-grab rounded-xl bg-white p-3 text-sm shadow-sm ring-1 ring-line active:cursor-grabbing">
                    <div className="flex items-start gap-2">
                      <input type="checkbox" name="ids" value={l.id} form="bulk" aria-label={`Select ${l.name}`} className="mt-1 h-4 w-4 shrink-0" />
                      <a href={`${base}/enquiries/${l.id}`} className="font-semibold text-navy hover:underline">{l.name}</a>
                    </div>
                    <p className="text-xs text-slate-500">{l.course ?? "General enquiry"}</p>
                    <div className="mt-2 flex flex-wrap gap-1 text-[11px]">
                      {l.high && !["enrolled", "closed"].includes(l.status) ? <span className="pill bg-red-50 font-semibold text-red-700">High</span> : null}{l.hot && !["enrolled", "closed"].includes(l.status) ? <span className="pill bg-orange-50 font-semibold text-orange-700">Hot</span> : null}{!l.hot && l.score && l.score !== "Cold" && !["enrolled", "closed"].includes(l.status) ? <span className={`pill ${l.score === "Hot" ? "bg-orange-50 text-orange-700" : "bg-amber-50 text-amber-800"}`}>{l.score}</span> : null}
                      {l.channel ? <span className="pill bg-mist text-slate-600">{l.channel}</span> : null}
                      {l.follow && l.status !== "closed" ? <span className={`pill ${l.overdue ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}>Follow-up {dayLabel(l.follow)}</span> : null}
                      {!l.follow && l.overdue ? <span className="pill bg-red-50 text-red-700">Waiting 24h+</span> : null}
                      {l.status === "closed" && l.lost ? <span className="pill bg-slate-100 text-slate-600">{l.lost}</span> : null}
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>{l.owner ?? "Unassigned"} · {l.age}</span>
                      <select aria-label="Move to stage" value={l.status} onChange={(e) => move(l.id, e.target.value)} className="rounded border border-line bg-white px-1 py-0.5 text-[11px] lg:hidden">
                        {COLS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                      </select>
                    </div>
                  </article>
                ))}
                {!col.length ? <p className="px-1 py-6 text-center text-xs text-slate-400">Drop leads here</p> : null}
              </div>
            </section>
          );
        })}
      </div>
      {closing ? (
        <div className="fixed inset-0 z-40 grid place-items-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label="Why was this lead lost?" onClick={(e) => { if (e.target === e.currentTarget) setClosing(null); }}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <p className="font-bold text-navy">Why didn&apos;t {closing.name} join?</p>
            <p className="muted mb-3 text-sm">This feeds the “why leads were lost” report.</p>
            {other === null ? <div className="grid gap-2">{(Object.entries(LOST_REASONS) as [LostReason, string][]).map(([k, t]) => (
              <button key={k} type="button" className="rounded-lg px-3 py-2 text-left text-sm ring-1 ring-line hover:bg-mist"
                onClick={() => { if (k === "other") { setOther(""); return; } const id = closing.id; setClosing(null); move(id, "closed", k); }}>{k === "other" ? "Other (type your own reason)…" : t}</button>
            ))}</div> : (
              <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); const t = other.trim(); if (!t) return; const id = closing.id; setClosing(null); move(id, "closed", "other", t); }}>
                <label className="block"><span className="label">Your own reason</span>
                  <input className="input" autoFocus maxLength={200} value={other} onChange={(e) => setOther(e.target.value)} placeholder="e.g. Moving abroad, wants weekend-only classes" /></label>
                <div className="flex gap-2"><button className="btn" disabled={!other.trim()}>Mark as lost</button><button type="button" className="btn-ghost" onClick={() => setOther(null)}>Back</button></div>
              </form>
            )}
            <button type="button" className="mt-3 text-sm text-slate-500 underline" onClick={() => setClosing(null)}>Cancel</button>
          </div>
        </div>
      ) : null}
    </>
  );
}
