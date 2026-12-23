"use client";
import { useMemo, useState, type ReactNode } from "react";

export type OrgNode = {
  id: string; name: string; email: string; phone: string; since: string; level: "bda" | "tl" | "stl" | "sm"; reportsTo: string | null; onLeave: boolean;
  leads: number; won: number; collected: number; target: number; outside?: boolean; // outside = a manager above the viewer: shown in chains only
};

const LEVEL = { sm: ["Sales Manager", "bg-[#1f3a5f] text-white"], stl: ["Senior Team Leader", "bg-[#335f8f] text-white"], tl: ["Team Leader", "bg-[#3d7a9a] text-white"], bda: ["BDA", "bg-[#3f7d57] text-white"] } as const;
const rs = (p: number) => "₹" + Math.round(p / 100).toLocaleString("en-IN");
const Pill = ({ l }: { l: OrgNode["level"] }) => <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${LEVEL[l][1]}`}>{LEVEL[l][0]}</span>;

// Org chart of the sales team: a tree from the top down, plus a name search that shows anyone's
// reporting chain, details and the people under them. The server passes only what the viewer may see.
export default function OrgTree({ nodes, month }: { nodes: OrgNode[]; month: string }) {
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const team = useMemo(() => nodes.filter((n) => !n.outside), [nodes]);
  const kids = useMemo(() => {
    const m = new Map<string, OrgNode[]>();
    for (const n of team) if (n.reportsTo && byId.has(n.reportsTo) && !byId.get(n.reportsTo)!.outside) m.set(n.reportsTo, [...(m.get(n.reportsTo) ?? []), n]);
    for (const l of m.values()) l.sort((a, b) => b.level.localeCompare(a.level) || a.name.localeCompare(b.name));
    return m;
  }, [team, byId]);
  // roots: people whose manager isn't in the viewer's tree (Admin, or above the viewer)
  const roots = useMemo(() => team.filter((n) => !n.reportsTo || !byId.has(n.reportsTo) || byId.get(n.reportsTo)!.outside)
    .sort((a, b) => "sm stl tl bda".indexOf(a.level) - "sm stl tl bda".indexOf(b.level) || a.name.localeCompare(b.name)), [team, byId]);
  const below = (id: string, seen = new Set<string>()): OrgNode[] => (kids.get(id) ?? []).filter((k) => !seen.has(k.id) && seen.add(k.id)).flatMap((k) => [k, ...below(k.id, seen)]);
  const chain = (n: OrgNode) => { const out: OrgNode[] = []; const seen = new Set([n.id]); let p = n.reportsTo ? byId.get(n.reportsTo) : undefined;
    while (p && !seen.has(p.id)) { out.push(p); seen.add(p.id); p = p.reportsTo ? byId.get(p.reportsTo) : undefined; } return out; };

  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(() => new Set(team.filter((n) => n.level === "sm" || n.level === "stl").map((n) => n.id)));
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? team.filter((n) => words.every((w) => `${n.name} ${n.email} ${n.phone} ${LEVEL[n.level][0]}`.toLowerCase().includes(w))).slice(0, 8) : [];
  const pick = (id: string) => {
    const n = byId.get(id); if (!n) return;
    setSel(id); setQ("");
    setOpen((o) => new Set([...o, ...chain(n).map((c) => c.id)])); // open the path to them
    // wide screens: details sit beside the tree, so bring the person's row into view; narrow screens: the details card below
    requestAnimationFrame(() => document.getElementById(innerWidth >= 1280 ? `org-${id}` : "org-details")?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  };
  const toggle = (id: string) => setOpen((o) => { const s = new Set(o); if (s.has(id)) s.delete(id); else s.add(id); return s; });
  const s = sel ? byId.get(sel) : undefined;

  const row = (n: OrgNode): ReactNode => {
    const k = kids.get(n.id) ?? [], all = below(n.id).length, isOpen = open.has(n.id);
    return (
      <li key={n.id} className="relative pl-6 before:absolute before:left-0 before:top-0 before:h-full before:border-l before:border-line after:absolute after:left-0 after:top-6 after:w-5 after:border-t after:border-line last:before:h-6">
        <div id={`org-${n.id}`} className={`my-1.5 flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 ring-1 ${sel === n.id ? "bg-mist ring-navy" : "bg-white ring-line"}`}>
          {k.length ? <button type="button" onClick={() => toggle(n.id)} aria-expanded={isOpen} aria-label={`${isOpen ? "Hide" : "Show"} people under ${n.name}`}
            className="grid size-8 place-items-center rounded-md text-lg leading-none text-slate-600 hover:bg-mist">{isOpen ? "▾" : "▸"}</button> : <span className="size-8" />}
          <button type="button" onClick={() => pick(n.id)} className="min-w-0 text-left font-semibold text-navy hover:underline">{n.name}</button>
          <Pill l={n.level} />
          {n.onLeave ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">On leave</span> : null}
          <span className="ml-auto text-xs text-slate-500">{k.length ? `${k.length} direct · ${all} total · ` : ""}{rs(n.collected)} this month</span>
        </div>
        {k.length && isOpen ? <ul>{k.map(row)}</ul> : null}
      </li>
    );
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <section className="card">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-60 flex-1">
            <input id="org-q" className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name, email or phone…" aria-label="Search the team"
              onKeyDown={(e) => { if (e.key === "Enter" && hits[0]) { e.preventDefault(); pick(hits[0].id); } }} />
            {hits.length ? <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-line">{hits.map((h) => (
              <li key={h.id}><button type="button" onClick={() => pick(h.id)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-mist">
                <span className="font-semibold text-navy">{h.name}</span><Pill l={h.level} /><span className="ml-auto truncate text-xs text-slate-500">under {chain(h)[0]?.name ?? "Admin"}</span></button></li>))}</ul>
              : words.length ? <p className="absolute inset-x-0 top-full z-10 mt-1 rounded-xl bg-white px-3 py-2.5 text-sm text-slate-500 shadow-lg ring-1 ring-line">No one matches “{q}”.</p> : null}
          </div>
          <button type="button" className="btn-ghost" onClick={() => setOpen(new Set(team.map((n) => n.id)))}>Expand all</button>
          <button type="button" className="btn-ghost" onClick={() => setOpen(new Set())}>Collapse all</button>
        </div>
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-500"><span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-white">Admin</span>{roots.some((r) => r.reportsTo && byId.get(r.reportsTo)?.outside) ? <span>→ {chain(roots[0]).reverse().map((c) => c.name).join(" → ")}</span> : null}</div>
        {roots.length ? <ul>{roots.map(row)}</ul> : <p className="muted mt-4 text-sm">No salespeople yet.</p>}
      </section>

      <aside id="org-details" className="card scroll-mt-6 self-start xl:sticky xl:top-6" aria-live="polite">
        {s ? <>
          <div className="flex flex-wrap items-start gap-2"><h2 className="text-xl font-bold text-navy">{s.name}</h2><Pill l={s.level} />{s.onLeave ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">On leave</span> : null}</div>
          <p className="mt-1 text-sm text-slate-600">{s.email}{s.phone ? <> · <a className="underline" href={`tel:${s.phone.replace(/\s/g, "")}`}>{s.phone}</a></> : null}</p>
          <p className="text-xs text-slate-500">In the team since {new Date(s.since).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" })}</p>

          <h3 className="mt-5 mb-2 text-sm font-semibold text-slate-500">Reports to</h3>
          <ol className="space-y-1.5">{[s, ...chain(s)].map((c, i) => (
            <li key={c.id} className="flex items-center gap-2" style={{ paddingLeft: `${i * 14}px` }}>{i ? <span className="text-slate-400">↳</span> : null}
              {c.outside || c.id === s.id ? <span className={c.id === s.id ? "font-semibold text-navy" : "text-slate-700"}>{c.name}</span> : <button type="button" onClick={() => pick(c.id)} className="text-brand-600 underline">{c.name}</button>}
              <span className="text-xs text-slate-500">{LEVEL[c.level][0]}</span></li>))}
            <li className="flex items-center gap-2" style={{ paddingLeft: `${(chain(s).length + 1) * 14}px` }}><span className="text-slate-400">↳</span><span className="text-slate-700">Admin</span></li></ol>

          <h3 className="mt-5 mb-2 text-sm font-semibold text-slate-500">This month ({month})</h3>
          <dl className="grid grid-cols-3 gap-2 text-center">{([["Leads", s.leads], ["Won", s.won], ["Collected", rs(s.collected)]] as const).map(([k, v]) => (
            <div key={k} className="rounded-xl bg-mist p-2"><dt className="text-xs text-slate-500">{k}</dt><dd className="font-bold text-navy">{v}</dd></div>))}</dl>
          {s.target ? <p className="mt-2 text-xs text-slate-500">{Math.round((s.collected / s.target) * 100)}% of the {rs(s.target)} target</p> : null}

          <h3 className="mt-5 mb-2 text-sm font-semibold text-slate-500">Works under them {below(s.id).length ? `(${below(s.id).length})` : ""}</h3>
          {(kids.get(s.id) ?? []).length ? <ul className="flex flex-wrap gap-2">{(kids.get(s.id) ?? []).map((k) => (
            <li key={k.id}><button type="button" onClick={() => pick(k.id)} className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm ring-1 ring-line hover:bg-mist">{k.name} <span className="text-xs text-slate-500">{LEVEL[k.level][0]}{(kids.get(k.id) ?? []).length ? ` · ${below(k.id).length}` : ""}</span></button></li>))}</ul>
            : <p className="muted text-sm">{s.level === "bda" ? "A BDA works their own leads." : "No one reports to them yet."}</p>}
        </> : <div className="py-6 text-center"><p className="font-semibold text-navy">Search or pick a name</p><p className="muted mt-1 text-sm">See who they report to, their details, this month&apos;s numbers and everyone who works under them.</p></div>}
      </aside>
    </div>
  );
}
