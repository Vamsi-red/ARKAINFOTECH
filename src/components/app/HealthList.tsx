import type { Issue } from "@/lib/content-health";

// Content health checklist, grouped, each line links to the fix; past `limit` the rest fold under "Show the other N".
export default function HealthList({ issues, limit = 50 }: { issues: Issue[]; limit?: number }) {
  if (!issues.length) return <p className="muted">Everything looks complete.</p>;
  const groups = [...new Set(issues.map((i) => i.group))];
  let left = limit;
  return (
    <div className="space-y-4">{groups.map((g) => {
      const items = issues.filter((i) => i.group === g).slice(0, Math.max(0, left));
      left -= items.length;
      return items.length ? (
        <div key={g}><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{g} · {issues.filter((i) => i.group === g).length}</p>
          <ul className="space-y-1.5 text-sm">{items.map((i) => <li key={i.text}><a className="flex gap-2 hover:text-brand-600" href={i.href}><span className="text-amber-500" aria-hidden="true">●</span>{i.text}</a></li>)}</ul></div>
      ) : null;
    })}{issues.length > limit ? <details><summary className="cursor-pointer text-sm font-medium text-brand-600">Show the other {issues.length - limit}</summary>
      <div className="mt-3"><HealthList issues={issues.slice(limit)} limit={issues.length} /></div></details> : null}</div>
  );
}
