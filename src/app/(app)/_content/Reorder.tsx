import Sortable from "@/components/app/Sortable";
import { reorderRows } from "@/app/actions/admin";
import type { Area } from "./area";

// "Order on the website" card for tables with sort_order.
export default function Reorder({ table, base, items, title = "Order on the website" }: {
  table: "courses" | "tracks" | "trainers" | "testimonials"; base: Area; items: { id: string; label: string; sub?: string }[]; title?: string;
}) {
  if (items.length < 2) return null;
  return (
    <form action={reorderRows} className="card mb-6">
      <input type="hidden" name="base" value={base} /><input type="hidden" name="table" value={table} />
      <div className="mb-2 flex items-center justify-between gap-3"><h2 className="font-bold text-navy">{title}</h2><button className="btn">Save order</button></div>
      <p className="muted mb-2 text-xs">Drag ⠿ or use ↑ ↓, then save.</p>
      <Sortable name="ids" compact items={items.map((i) => ({ key: i.id, node: <p className="text-sm"><b className="text-navy">{i.label}</b>{i.sub ? <span className="text-slate-500"> · {i.sub}</span> : null}</p> }))} />
    </form>
  );
}
