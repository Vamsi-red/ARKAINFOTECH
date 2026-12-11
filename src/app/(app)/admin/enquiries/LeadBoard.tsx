"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { moveLead } from "@/app/actions/leads";

export type BoardLead = { id: string; name: string; phone: string; course: string | null; status: string; owner: string | null; follow: string | null; overdue: boolean; channel: string | null; age: string };
const COLS: [string, string][] = [["new", "New"], ["contacted", "Contacted"], ["interested", "Interested"], ["enrolled", "Enrolled"], ["closed", "Closed"]];
const TONE: Record<string, string> = { new: "border-t-blue-500", contacted: "border-t-indigo-500", interested: "border-t-violet-500", enrolled: "border-t-emerald-500", closed: "border-t-slate-400" };

// Drag cards between stages (or use the stage menu on touch screens).
export default function LeadBoard({ leads }: { leads: BoardLead[] }) {
  const router = useRouter();
  const [items, setItems] = useState(leads);
  const [over, setOver] = useState<string | null>(null);
  const [, start] = useTransition();
  function move(id: string, status: string) {
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, status } : x)));
    start(async () => { await moveLead(id, status); router.refresh(); });
  }
  return (
    <div className="grid gap-4 overflow-x-auto pb-4 lg:grid-cols-5" style={{ minWidth: 0 }}>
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
                  <a href={`/admin/enquiries/${l.id}`} className="font-semibold text-navy hover:underline">{l.name}</a>
                  <p className="text-xs text-slate-500">{l.course ?? "General enquiry"}</p>
                  <div className="mt-2 flex flex-wrap gap-1 text-[11px]">
                    {l.channel ? <span className="pill bg-mist text-slate-600">{l.channel}</span> : null}
                    {l.follow ? <span className={`pill ${l.overdue ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}>📅 {l.follow}</span> : null}
                    {!l.follow && l.overdue ? <span className="pill bg-red-50 text-red-700">Waiting 24h+</span> : null}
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
  );
}
