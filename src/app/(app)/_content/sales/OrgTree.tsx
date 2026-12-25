"use client";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";

type Level = "bda" | "tl" | "stl" | "sm";
export type OrgNode = {
  id: string; name: string; email: string; phone: string; since: string; role: string; level?: Level; // level: salespeople only
  title?: string; dept?: string | null; code?: string; kind?: string; heads?: string[]; // employee details (admin view)
  reportsTo: string | null; onLeave: boolean; until?: string | null; wfh?: boolean; noLeads?: boolean; // until: last day of approved leave; noLeads: not in the auto-assign list
  leads: number; won: number; collected: number; target: number; outside?: boolean; // outside = a manager above the viewer: shown in chains only
};
export type OrgDept = { id: string; name: string; head: string | null };
// a position not filled yet: under the person it will report to, else in its department
export type OrgVacancy = { id: string; title: string; level: Level | null; reportsTo: string | null; dept: string | null; note: string | null };

const LEVEL = { sm: ["Sales Manager", "bg-[#1f3a5f] text-white"], stl: ["Senior Team Leader", "bg-[#335f8f] text-white"], tl: ["Team Leader", "bg-[#3d7a9a] text-white"], bda: ["BDA", "bg-[#3f7d57] text-white"] } as const;
const ROLE = { trainer: ["Trainer", "bg-[#6b4a94] text-white"], manager: ["Content manager", "bg-[#8a5226] text-white"], hr: ["HR", "bg-[#0f6464] text-white"], accounts: ["Accounts", "bg-[#5b6420] text-white"], placement: ["Placements", "bg-[#1d5c8a] text-white"], operations: ["Operations", "bg-[#7a3b52] text-white"] } as Record<string, readonly [string, string]>;
const badge = (n: OrgNode) => (n.level ? LEVEL[n.level] : ROLE[n.role]) ?? (["Staff", "bg-slate-600 text-white"] as const);
const RANK = { sm: 4, stl: 3, tl: 2, bda: 1 } as const;
const order = (a: OrgNode, b: OrgNode) => (b.level ? RANK[b.level] : 0) - (a.level ? RANK[a.level] : 0) || a.name.localeCompare(b.name);
const rs = (p: number) => "₹" + Math.round(p / 100).toLocaleString("en-IN");
const Pill = ({ n }: { n: OrgNode }) => <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${badge(n)[1]}`}>{badge(n)[0]}</span>;
const NO_DEPT = "none";
const shortDay = (d: string) => new Date(`${d}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
// availability pills: on leave (till when), working from home, not getting new leads
const Away = ({ n }: { n: OrgNode }) => <>
  {n.onLeave ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">On leave{n.until ? ` till ${shortDay(n.until)}` : ""}</span> : null}
  {n.wfh ? <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs text-sky-800">Working from home</span> : null}
  {n.noLeads && !n.onLeave ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600" title="Not in the auto-assign list on the Team page">No new leads</span> : null}
</>;

// Org chart: a tree from the top down (grouped by department when `depts` is given), plus a name search that
// shows anyone's reporting chain, details and the people under them. The server passes only what the viewer may see.
export default function OrgTree({ nodes, month, depts, admins, vacancies = [] }: { nodes: OrgNode[]; month: string; depts?: OrgDept[]; admins?: string[]; vacancies?: OrgVacancy[] }) {
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const team = useMemo(() => nodes.filter((n) => !n.outside), [nodes]);
  const kids = useMemo(() => {
    const m = new Map<string, OrgNode[]>();
    for (const n of team) if (n.reportsTo && byId.has(n.reportsTo) && !byId.get(n.reportsTo)!.outside) m.set(n.reportsTo, [...(m.get(n.reportsTo) ?? []), n]);
    for (const l of m.values()) l.sort(order);
    return m;
  }, [team, byId]);
  const vacs = useMemo(() => {
    const m = new Map<string, OrgVacancy[]>();
    for (const v of vacancies) { const k = v.reportsTo && byId.has(v.reportsTo) && !byId.get(v.reportsTo)!.outside ? v.reportsTo : `dept:${depts?.some((d) => d.id === v.dept) ? v.dept : NO_DEPT}`; m.set(k, [...(m.get(k) ?? []), v]); }
    return m;
  }, [vacancies, byId, depts]);
  // roots: people whose manager isn't in the viewer's tree (Admin, or above the viewer)
  const roots = useMemo(() => team.filter((n) => !n.reportsTo || !byId.has(n.reportsTo) || byId.get(n.reportsTo)!.outside).sort(order), [team, byId]);
  const deptName = (id?: string | null) => depts?.find((d) => d.id === id)?.name;
  const groups = useMemo(() => depts ? [...depts.map((d) => ({ ...d, roots: roots.filter((r) => r.dept === d.id) })), { id: NO_DEPT, name: "No department", head: null, roots: roots.filter((r) => !depts.some((d) => d.id === r.dept)) }]
    .filter((g) => g.roots.length || vacs.has(`dept:${g.id}`) || g.id !== NO_DEPT) : null, [depts, roots, vacs]);
  const below = (id: string, seen = new Set<string>()): OrgNode[] => (kids.get(id) ?? []).filter((k) => !seen.has(k.id) && seen.add(k.id)).flatMap((k) => [k, ...below(k.id, seen)]);
  const chain = (n: OrgNode) => { const out: OrgNode[] = []; const seen = new Set([n.id]); let p = n.reportsTo ? byId.get(n.reportsTo) : undefined;
    while (p && !seen.has(p.id)) { out.push(p); seen.add(p.id); p = p.reportsTo ? byId.get(p.reportsTo) : undefined; } return out; };
  const groupOf = (n: OrgNode) => { const top = [n, ...chain(n)].filter((c) => !c.outside).at(-1)!; return `dept:${depts?.some((d) => d.id === top.dept) ? top.dept : NO_DEPT}`; };

  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(() => new Set([...team.filter((n) => n.level === "sm" || n.level === "stl").map((n) => n.id), ...(depts ?? []).map((d) => `dept:${d.id}`), `dept:${NO_DEPT}`]));
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? team.filter((n) => words.every((w) => `${n.name} ${n.email} ${n.phone} ${badge(n)[0]} ${n.title ?? ""} ${deptName(n.dept) ?? ""} ${n.code ?? ""}`.toLowerCase().includes(w))).slice(0, 8) : [];
  const pick = (id: string) => {
    const n = byId.get(id); if (!n) return;
    setSel(id); setQ("");
    setOpen((o) => new Set([...o, ...chain(n).map((c) => c.id), groupOf(n)])); // open the path to them
    // wide screens: details sit beside the tree, so bring the person's row into view; narrow screens: the details card below
    requestAnimationFrame(() => document.getElementById(innerWidth >= 1280 ? `org-${id}` : "org-details")?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  };
  const toggle = (id: string) => setOpen((o) => { const s = new Set(o); if (s.has(id)) s.delete(id); else s.add(id); return s; });
  const s = sel ? byId.get(sel) : undefined;

  const branch = "relative pl-6 before:absolute before:left-0 before:top-0 before:h-full before:border-l before:border-line after:absolute after:left-0 after:top-6 after:w-5 after:border-t after:border-line last:before:h-6";
  const caret = (id: string, label: string) => <button type="button" onClick={() => toggle(id)} aria-expanded={open.has(id)} aria-label={`${open.has(id) ? "Hide" : "Show"} ${label}`}
    className="grid size-8 place-items-center rounded-md text-lg leading-none text-slate-600 hover:bg-mist">{open.has(id) ? "▾" : "▸"}</button>;
  const vrow = (v: OrgVacancy): ReactNode => (
    <li key={v.id} className={branch}>
      <div className="my-1.5 flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
        <span className="size-8" /><span className="font-semibold text-slate-600">Vacant: {v.title}</span>
        {v.level ? <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold opacity-70 ${LEVEL[v.level][1]}`}>{LEVEL[v.level][0]}</span> : null}
        {v.note ? <span className="text-xs text-slate-500">{v.note}</span> : null}
      </div>
    </li>
  );
  const row = (n: OrgNode): ReactNode => {
    const k = kids.get(n.id) ?? [], v = vacs.get(n.id) ?? [], all = below(n.id).length;
    return (
      <li key={n.id} className={branch}>
        <div id={`org-${n.id}`} className={`my-1.5 flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 ring-1 ${sel === n.id ? "bg-mist ring-navy" : "bg-white ring-line"}`}>
          {k.length || v.length ? caret(n.id, `people under ${n.name}`) : <span className="size-8" />}
          <button type="button" onClick={() => pick(n.id)} className="min-w-0 text-left font-semibold text-navy hover:underline">{n.name}</button>
          <Pill n={n} />
          {n.title && n.title !== badge(n)[0] ? <span className="text-xs text-slate-600">{n.title}</span> : null}
          {n.heads?.length ? <span className="rounded-full bg-mist px-2 py-0.5 text-xs font-semibold text-navy">Head of {n.heads.join(", ")}</span> : null}
          <Away n={n} />
          <span className="ml-auto text-xs text-slate-500">{[k.length ? `${k.length} direct · ${all} total` : "", v.length ? `${v.length} vacant` : "", n.level ? `${rs(n.collected)} this month` : ""].filter(Boolean).join(" · ")}</span>
        </div>
        {(k.length || v.length) && open.has(n.id) ? <ul>{k.map(row)}{v.map(vrow)}</ul> : null}
      </li>
    );
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <section className="card">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-60 flex-1">
            <input id="org-q" className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={depts ? "Search a name, email, phone, ID or department…" : "Search a name, email or phone…"} aria-label="Search the team"
              onKeyDown={(e) => { if (e.key === "Enter" && hits[0]) { e.preventDefault(); pick(hits[0].id); } }} />
            {hits.length ? <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-line">{hits.map((h) => (
              <li key={h.id}><button type="button" onClick={() => pick(h.id)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-mist">
                <span className="font-semibold text-navy">{h.name}</span><Pill n={h} /><span className="ml-auto truncate text-xs text-slate-500">under {chain(h)[0]?.name ?? "Admin"}</span></button></li>))}</ul>
              : words.length ? <p className="absolute inset-x-0 top-full z-10 mt-1 rounded-xl bg-white px-3 py-2.5 text-sm text-slate-500 shadow-lg ring-1 ring-line">No one matches “{q}”.</p> : null}
          </div>
          <button type="button" className="btn-ghost" onClick={() => setOpen(new Set([...team.map((n) => n.id), ...(groups ?? []).map((g) => `dept:${g.id}`)]))}>Expand all</button>
          <button type="button" className="btn-ghost" onClick={() => setOpen(new Set())}>Collapse all</button>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-500"><span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-white">Admin</span>
          {admins?.length ? <span className="font-normal">{admins.join(", ")}</span> : null}
          {roots.some((r) => r.reportsTo && byId.get(r.reportsTo)?.outside) ? <span>→ {chain(roots[0]).reverse().map((c) => c.name).join(" → ")}</span> : null}</div>
        {groups ? <ul>{groups.map((g) => {
          const id = `dept:${g.id}`, n = g.id === NO_DEPT ? g.roots.length : team.filter((x) => x.dept === g.id).length, gv = vacs.get(id) ?? [];
          return <li key={id} className={branch}>
            <div className="my-1.5 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-line">
              {g.roots.length || gv.length ? caret(id, `the ${g.name} department`) : <span className="size-8" />}
              <span className="font-bold text-slate-800">{g.name}</span>
              <span className="text-xs text-slate-500">{g.head ? `Head: ${g.head}` : g.id === NO_DEPT ? "Set their department on the Team page" : "No head yet"}</span>
              <span className="ml-auto text-xs text-slate-500">{n ? `${n} ${n === 1 ? "person" : "people"}${g.roots.length ? "" : ", reporting into another department"}` : "No one yet"}</span>
            </div>
            {(g.roots.length || gv.length) && open.has(id) ? <ul>{g.roots.map(row)}{gv.map(vrow)}</ul> : null}
          </li>;
        })}</ul>
          : roots.length ? <ul>{roots.map(row)}</ul> : <p className="muted mt-4 text-sm">No salespeople yet.</p>}
      </section>

      <aside id="org-details" className="card scroll-mt-6 self-start xl:sticky xl:top-6" aria-live="polite">
        {s ? <>
          <div className="flex flex-wrap items-start gap-2"><h2 className="text-xl font-bold text-navy">{s.name}</h2><Pill n={s} /><Away n={s} /></div>
          {s.title || s.dept || s.code ? <p className="mt-1 text-sm font-semibold text-slate-700">{[s.title, deptName(s.dept), s.code].filter(Boolean).join(" · ")}</p> : null}
          {s.heads?.length ? <p className="mt-1 text-sm text-navy">Head of {s.heads.join(", ")}</p> : null}
          <p className="mt-1 text-sm text-slate-600">{s.email}{s.phone ? <> · <a className="underline" href={`tel:${s.phone.replace(/\s/g, "")}`}>{s.phone}</a></> : null}</p>
          <p className="text-xs text-slate-500">{s.kind ? `${s.kind} · joined` : "In the team since"} {new Date(s.since).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" })}</p>

          <h3 className="mt-5 mb-2 text-sm font-semibold text-slate-500">Reports to</h3>
          <ol className="space-y-1.5">{[s, ...chain(s)].map((c, i) => (
            <li key={c.id} className="flex items-center gap-2" style={{ paddingLeft: `${i * 14}px` }}>{i ? <span className="text-slate-400">↳</span> : null}
              {c.outside || c.id === s.id ? <span className={c.id === s.id ? "font-semibold text-navy" : "text-slate-700"}>{c.name}</span> : <button type="button" onClick={() => pick(c.id)} className="text-brand-600 underline">{c.name}</button>}
              <span className="text-xs text-slate-500">{c.title || badge(c)[0]}</span></li>))}
            <li className="flex items-center gap-2" style={{ paddingLeft: `${(chain(s).length + 1) * 14}px` }}><span className="text-slate-400">↳</span><span className="text-slate-700">Admin</span></li></ol>

          {s.level ? <>
            <h3 className="mt-5 mb-2 text-sm font-semibold text-slate-500">This month ({month})</h3>
            <dl className="grid grid-cols-3 gap-2 text-center">{([["Leads", s.leads], ["Won", s.won], ["Collected", rs(s.collected)]] as const).map(([k, v]) => (
              <div key={k} className="rounded-xl bg-mist p-2"><dt className="text-xs text-slate-500">{k}</dt><dd className="font-bold text-navy">{v}</dd></div>))}</dl>
            {s.target ? <p className="mt-2 text-xs text-slate-500">{Math.round((s.collected / s.target) * 100)}% of the {rs(s.target)} target</p> : null}
          </> : null}

          <h3 className="mt-5 mb-2 text-sm font-semibold text-slate-500">Works under them {below(s.id).length ? `(${below(s.id).length})` : ""}</h3>
          {(kids.get(s.id) ?? []).length ? <ul className="flex flex-wrap gap-2">{(kids.get(s.id) ?? []).map((k) => (
            <li key={k.id}><button type="button" onClick={() => pick(k.id)} className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm ring-1 ring-line hover:bg-mist">{k.name} <span className="text-xs text-slate-500">{k.title || badge(k)[0]}{(kids.get(k.id) ?? []).length ? ` · ${below(k.id).length}` : ""}</span></button></li>))}</ul>
            : <p className="muted text-sm">{s.level === "bda" ? "A BDA works their own leads." : "No one reports to them yet."}</p>}
          {vacs.get(s.id)?.length ? <p className="mt-2 text-sm text-slate-600">Vacant under them: {vacs.get(s.id)!.map((v) => v.title).join(", ")}</p> : null}
          {depts ? <p className="mt-5 text-sm"><Link href={`/admin/team/${s.id}`} className="text-brand-600 underline">Edit employee details</Link></p> : null}
        </> : <div className="py-6 text-center"><p className="font-semibold text-navy">Search or pick a name</p><p className="muted mt-1 text-sm">See who they report to, their details{depts ? "" : ", this month's numbers"} and everyone who works under them.</p></div>}
      </aside>
    </div>
  );
}
