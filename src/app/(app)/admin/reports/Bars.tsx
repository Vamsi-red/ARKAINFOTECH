// Horizontal bars: label, bar scaled to the biggest value, then the figure (and an optional note under it).
export default function Bars({ rows }: { rows: { label: string; value: number; sub?: string; text: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return <ul className="space-y-2">{rows.map((r) => (
    <li key={r.label} className="grid grid-cols-[7rem_1fr_auto] items-center gap-3 text-sm">
      <span className="truncate text-slate-600" title={r.label}>{r.label}</span>
      <span className="h-3 rounded-full bg-mist"><span className="block h-3 rounded-full bg-brand" style={{ width: `${(Math.max(0, r.value) / max) * 100}%` }} /></span>
      <span className="text-right font-semibold tabular-nums">{r.text}{r.sub ? <span className="block text-xs font-normal text-slate-500">{r.sub}</span> : null}</span>
    </li>))}</ul>;
}
