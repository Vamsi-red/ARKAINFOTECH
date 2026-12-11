"use client";
import { useState, type ReactNode } from "react";

// Drag (desktop) or ↑/↓ (touch, keyboard) to reorder. Submits the new order as a hidden
// comma-separated list of keys under `name`, so it works inside any server-action form.
export default function Sortable({ name, items, compact }: { name: string; items: { key: string; node: ReactNode }[]; compact?: boolean }) {
  const [order, setOrder] = useState(items.map((i) => i.key));
  const [drag, setDrag] = useState<string | null>(null);
  const byKey = new Map(items.map((i) => [i.key, i.node]));
  const move = (from: number, to: number) => setOrder((o) => {
    if (to < 0 || to >= o.length) return o;
    const n = [...o]; const [k] = n.splice(from, 1); n.splice(to, 0, k); return n;
  });
  return (
    <>
      <input type="hidden" name={name} value={order.join(",")} />
      <ol className={compact ? "divide-y divide-line" : "space-y-3"}>
        {order.map((k, i) => (
          <li key={k} onDragOver={(e) => { e.preventDefault(); if (drag && drag !== k) move(order.indexOf(drag), i); }}
            className={`flex items-start gap-2 ${compact ? "py-2" : ""} ${drag === k ? "opacity-50" : ""}`}>
            <span className="flex shrink-0 flex-col items-center pt-1 text-slate-400">
              <span draggable onDragStart={(e) => { setDrag(k); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setDrag(null)}
                className="cursor-grab select-none px-1 text-lg leading-none active:cursor-grabbing" title="Drag to reorder" aria-hidden>⠿</span>
              <button type="button" onClick={() => move(i, i - 1)} disabled={i === 0} className="p-1.5 text-sm disabled:opacity-30" aria-label="Move up">▲</button>
              <button type="button" onClick={() => move(i, i + 1)} disabled={i === order.length - 1} className="p-1.5 text-sm disabled:opacity-30" aria-label="Move down">▼</button>
            </span>
            <div className="min-w-0 flex-1">{byKey.get(k)}</div>
          </li>
        ))}
      </ol>
    </>
  );
}
