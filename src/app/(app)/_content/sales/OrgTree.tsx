"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { moveInOrg } from "@/app/actions/admin";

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
const TOP = "top"; // the Admin card at the top of the chart
const TONES = ["bg-violet-50 text-violet-700", "bg-rose-50 text-rose-700", "bg-emerald-50 text-emerald-700", "bg-amber-50 text-amber-800", "bg-sky-50 text-sky-700", "bg-indigo-50 text-indigo-700"];
const initials = (name: string) => (name.includes("@") ? name[0] : name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("")).toUpperCase() || "?";
const shortDay = (d: string) => new Date(`${d}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
// availability pills: on leave (till when), working from home, not getting new leads
const Away = ({ n }: { n: OrgNode }) => <>
  {n.onLeave ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">On leave{n.until ? ` till ${shortDay(n.until)}` : ""}</span> : null}
  {n.wfh ? <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs text-sky-800">Working from home</span> : null}
  {n.noLeads && !n.onLeave ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600" title="Not in the auto-assign list on the Team page">No new leads</span> : null}
</>;

// Org chart: a tree from the top down (grouped by department when `depts` is given), plus a name search that
// shows anyone's reporting chain, details and the people under them. The server passes only what the viewer may see.
// `admins` = the admin view, where each card has Move; `focus`: someone just moved, selected and shown in their new place.
export default function OrgTree({ nodes, month, depts, admins, vacancies = [], focus }: { nodes: OrgNode[]; month: string; depts?: OrgDept[]; admins?: string[]; vacancies?: OrgVacancy[]; focus?: string }) {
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
    for (const v of vacancies) if (v.reportsTo && byId.has(v.reportsTo) && !byId.get(v.reportsTo)!.outside) m.set(v.reportsTo, [...(m.get(v.reportsTo) ?? []), v]);
    return m;
  }, [vacancies, byId]);
  // roots: people whose manager isn't in the viewer's tree (Admin, or above the viewer)
  const roots = useMemo(() => team.filter((n) => !n.reportsTo || !byId.has(n.reportsTo) || byId.get(n.reportsTo)!.outside).sort(order), [team, byId]);
  const deptName = (id?: string | null) => depts?.find((d) => d.id === id)?.name;
  const below = (id: string, seen = new Set<string>()): OrgNode[] => (kids.get(id) ?? []).filter((k) => !seen.has(k.id) && seen.add(k.id)).flatMap((k) => [k, ...below(k.id, seen)]);
  const chain = (n: OrgNode) => { const out: OrgNode[] = []; const seen = new Set([n.id]); let p = n.reportsTo ? byId.get(n.reportsTo) : undefined;
    while (p && !seen.has(p.id)) { out.push(p); seen.add(p.id); p = p.reportsTo ? byId.get(p.reportsTo) : undefined; } return out; };
  const topVacs = useMemo(() => vacancies.filter((v) => !v.reportsTo || !byId.has(v.reportsTo) || byId.get(v.reportsTo)!.outside), [vacancies, byId]);

  const [q, setQ] = useState("");
  const moved = focus ? byId.get(focus) : undefined;
  const [sel, setSel] = useState<string | null>(moved?.id ?? null);
  // open at first: the top of the chart and the people right under it (their teams show), plus sales managers and the path to someone just moved
  const [open, setOpen] = useState<Set<string>>(() => new Set([TOP, ...roots.map((n) => n.id), ...team.filter((n) => n.level === "sm" || n.level === "stl").map((n) => n.id), ...(moved ? chain(moved).map((c) => c.id) : [])]));
  useEffect(() => { if (moved) document.getElementById(`org-${moved.id}`)?.scrollIntoView({ block: "center", inline: "center" }); }, [moved]);
  // Move: who they can report to, by the same rules as the server (moveInOrg): not themselves or anyone under them;
  // salespeople only to someone in Sales at a higher level (a Sales Manager only to Admin)
  const [moving, setMoving] = useState<OrgNode | null>(null);
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (moving) dlg.current?.showModal(); }, [moving]);
  const bosses = (n: OrgNode) => { const out = new Set([n.id, ...below(n.id).map((x) => x.id)]);
    return team.filter((c) => !out.has(c.id) && (!n.level || (c.level && RANK[c.level] > RANK[n.level]))).sort(order); };
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? team.filter((n) => words.every((w) => `${n.name} ${n.email} ${n.phone} ${badge(n)[0]} ${n.title ?? ""} ${deptName(n.dept) ?? ""} ${n.code ?? ""}`.toLowerCase().includes(w))).slice(0, 8) : [];
  const pick = (id: string) => {
    const n = byId.get(id); if (!n) return;
    setSel(id); setQ("");
    setOpen((o) => new Set([...o, TOP, ...chain(n).map((c) => c.id)])); // open the path to them
    // wide screens: details sit beside the chart, so bring the person's card into view; narrow screens: the details card below
    requestAnimationFrame(() => document.getElementById(innerWidth >= 1280 ? `org-${id}` : "org-details")?.scrollIntoView({ block: "nearest", inline: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  };
  const toggle = (id: string) => setOpen((o) => { const s = new Set(o); if (s.has(id)) s.delete(id); else s.add(id); return s; });
  const s = sel ? byId.get(sel) : undefined;

  // a team shows when it is open; a level whose people have no open team below them is stacked (app.css .org)
  const shows = (id: string) => open.has(id) && ((kids.get(id)?.length ?? 0) + (vacs.get(id)?.length ?? 0)) > 0;
  const under = (label: string, id: string, n: number, v = 0) => n || v ? <button type="button" onClick={() => toggle(id)} aria-expanded={open.has(id)} aria-label={`${open.has(id) ? "Hide" : "Show"} ${label}`}
    className="mt-2 inline-flex h-7 items-center rounded-md border border-line bg-white px-2 text-[12.5px] font-medium text-slate-700 hover:bg-slate-100">{open.has(id) ? "−" : "+"} {[n ? `${n} under` : "", v ? `${v} vacant` : ""].filter(Boolean).join(" · ")}</button> : null;
  const face = (key: string, name: string) => <span className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold ${TONES[[...key].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length]}`} aria-hidden="true">{initials(name)}</span>;
  const vcard = (v: OrgVacancy): ReactNode => (
    <div className="org-card vacant">
      <p className="text-xs font-medium text-slate-500">Vacant</p>
      <p className="font-semibold text-slate-700">{v.title}</p>
      {v.level && LEVEL[v.level][0] !== v.title ? <p className="text-xs text-slate-500">{LEVEL[v.level][0]}</p> : null}
      {v.note ? <p className="text-xs text-slate-500">{v.note}</p> : null}
    </div>
  );
  const card = (n: OrgNode) => (
    <div id={`org-${n.id}`} className={`org-card scroll-m-6 ${sel === n.id ? "ring-2 ring-brand" : ""}`}>
      <div className="flex items-start gap-2">{face(n.id, n.name)}
        <div className="min-w-0">
          <button type="button" onClick={() => pick(n.id)} className="text-left font-semibold leading-snug text-brand hover:underline">{n.name}</button>
          <p className="text-xs text-slate-500">{n.title || badge(n)[0]}</p>
          {deptName(n.dept) ? <p className="text-xs text-slate-500">{deptName(n.dept)}</p> : null}
          {n.heads?.length ? <p className="text-xs font-semibold text-slate-700">Head of {n.heads.join(", ")}</p> : null}
        </div></div>
      {n.onLeave || n.wfh || n.noLeads ? <div className="mt-2 flex flex-wrap gap-1"><Away n={n} /></div> : null}
      {n.level ? <p className="mt-1.5 text-xs text-slate-500">{rs(n.collected)} collected this month</p> : null}
      {under(`people under ${n.name}`, n.id, below(n.id).length, vacs.get(n.id)?.length ?? 0)}
      {admins ? <button type="button" onClick={() => setMoving(n)} aria-label={`Move ${n.name}`} className="mt-2 ml-1.5 inline-flex h-7 items-center rounded-md border border-line bg-white px-2 text-[12.5px] font-medium text-slate-700 hover:bg-slate-100">Move</button> : null}
    </div>
  );
  const branch = (list: OrgNode[], vlist: OrgVacancy[]): ReactNode => (
    <ul className={list.some((c) => shows(c.id)) ? undefined : "stack"}>
      {list.map((c) => <li key={c.id}>{card(c)}{shows(c.id) ? branch(kids.get(c.id) ?? [], vacs.get(c.id) ?? []) : null}</li>)}
      {vlist.map((v) => <li key={v.id}>{vcard(v)}</li>)}
    </ul>
  );

  return (
    <div className={s ? "grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]" : ""}>
      <section className="card min-w-0">
        <div className="mb-4 flex flex-wrap items-start gap-2">
          <div className="mr-auto"><h3 className="font-semibold text-slate-900">Organisation chart</h3><p className="muted mt-0.5">Who works under whom. Press + to open a team, or a name to see the person.</p></div>
          <div className="relative w-full min-w-60 sm:w-80">
            <input id="org-q" className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={depts ? "Search a name, email, phone, ID or department…" : "Search a name, email or phone…"} aria-label="Search the team"
              onKeyDown={(e) => { if (e.key === "Enter" && hits[0]) { e.preventDefault(); pick(hits[0].id); } }} />
            {hits.length ? <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-line">{hits.map((h) => (
              <li key={h.id}><button type="button" onClick={() => pick(h.id)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-mist">
                <span className="font-semibold text-navy">{h.name}</span><Pill n={h} /><span className="ml-auto truncate text-xs text-slate-500">under {chain(h)[0]?.name ?? "Admin"}</span></button></li>))}</ul>
              : words.length ? <p className="absolute inset-x-0 top-full z-10 mt-1 rounded-xl bg-white px-3 py-2.5 text-sm text-slate-500 shadow-lg ring-1 ring-line">No one matches “{q}”.</p> : null}
          </div>
          <button type="button" className="btn-ghost" onClick={() => setOpen(new Set([TOP, ...team.map((n) => n.id)]))}>Open all</button>
          <button type="button" className="btn-ghost" onClick={() => setOpen(new Set())}>Close all</button>
        </div>
        {roots.some((r) => r.reportsTo && byId.get(r.reportsTo)?.outside) ? <p className="mb-3 text-sm text-slate-500">Admin → {chain(roots[0]).reverse().map((c) => c.name).join(" → ")}</p> : null}
        <div className="org-scroll">
          {admins ? <ul className="org">
            <li><div className="org-card boss"><div className="flex items-start gap-2">{face("admin", admins[0] ?? "Admin")}
              <div className="min-w-0"><p className="font-semibold leading-snug text-brand-600">{admins.length ? admins.join(", ") : "Admin"}</p><p className="text-xs text-slate-500">Admin</p></div></div>
              {under("everyone under Admin", TOP, team.length, topVacs.length)}</div>
              {open.has(TOP) && (roots.length || topVacs.length) ? branch(roots, topVacs) : null}</li>
          </ul> : roots.length ? <ul className="org">{roots.map((n) => <li key={n.id}>{card(n)}{shows(n.id) ? branch(kids.get(n.id) ?? [], vacs.get(n.id) ?? []) : null}</li>)}</ul> : null}
          {admins ? !team.length && !topVacs.length ? <p className="muted mt-4 text-center">No one on the team yet.</p> : null : !roots.length ? <p className="muted text-center">No salespeople yet.</p> : null}
        </div>
      </section>

      {s ? <aside id="org-details" className="card mt-6 scroll-mt-20 self-start xl:sticky xl:top-20 xl:mt-0" aria-live="polite">
        <>
          <div className="flex flex-wrap items-start gap-2"><h2 className="text-xl font-bold text-navy">{s.name}</h2><Pill n={s} /><Away n={s} />
            <button type="button" onClick={() => setSel(null)} className="ml-auto grid size-8 place-items-center rounded-md text-lg text-slate-500 hover:bg-slate-50" aria-label="Close details">×</button></div>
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
        </>
      </aside> : null}
      {admins ? <dialog ref={dlg} onClose={() => setMoving(null)} aria-labelledby="move-t" className="m-auto w-[min(440px,calc(100vw-24px))] rounded-[10px] bg-white text-ink shadow-2xl backdrop:bg-slate-900/40">
        {moving ? <form action={moveInOrg}>
          <header className="flex items-center justify-between border-b border-line px-[18px] py-3.5"><h2 id="move-t" className="text-[17px] font-semibold">Move {moving.name}</h2>
            <button type="button" onClick={() => dlg.current?.close()} className="grid size-8 place-items-center rounded-md text-lg text-slate-500 hover:bg-slate-100" aria-label="Close">×</button></header>
          <div className="px-[18px] py-4">
            <input type="hidden" name="id" value={moving.id} />
            <label className="label" htmlFor="move-to">Reports to</label>
            <select id="move-to" name="reports_to" className="input" defaultValue={moving.reportsTo ?? ""}>
              <option value="">Admin</option>
              {bosses(moving).map((c) => <option key={c.id} value={c.id}>{c.name} · {c.title || badge(c)[0]}</option>)}
            </select>
            {moving.level || below(moving.id).length ? <p className="mt-2 text-xs text-slate-500">{[moving.level === "sm" ? "A Sales Manager reports to Admin." : moving.level ? `A ${LEVEL[moving.level][0]} reports to someone in Sales at a higher level.` : "",
              below(moving.id).length === 1 ? "The person under them moves with them." : below(moving.id).length ? `The ${below(moving.id).length} people under them move with them.` : ""].filter(Boolean).join(" ")}</p> : null}
          </div>
          <footer className="flex justify-end gap-2 border-t border-line bg-slate-50 px-[18px] py-3 rounded-b-[10px]"><button type="button" className="btn-ghost" onClick={() => dlg.current?.close()}>Cancel</button><button className="btn">Move</button></footer>
        </form> : null}
      </dialog> : null}
    </div>
  );
}
