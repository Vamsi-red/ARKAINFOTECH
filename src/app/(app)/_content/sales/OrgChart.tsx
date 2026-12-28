import { LEVELS, levelOf, monthOf, monthRange, monthStats, rank } from "@/lib/sales-team";
import { createAdminClient } from "@/lib/supabase/admin";
import { awayToday, getAssignment } from "@/lib/assign";
import { EMPLOYMENT_STATUS, EMPLOYMENT_TYPES } from "@/lib/org";
import { Flash, PageTitle, when } from "@/components/app/ui";
import { STAFF_ROLES } from "@/lib/hr";
import { addVacancy, postVacancy, removeVacancy } from "@/app/actions/admin";
import { getContent } from "@/lib/content";
import OrgTree, { type OrgDept, type OrgNode, type OrgVacancy } from "./OrgTree";

const CHANGE_FIELDS = ["reports_to", "sales_level", "role", "department_id", "designation"];
const ROLE_NAME: Record<string, string> = { counsellor: "Sales", trainer: "Trainer", manager: "Content manager", hr: "HR", accounts: "Accounts", admin: "Admin", student: "Student" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Reporting-line, level, role, department and designation changes, newest first, as sentences with names.
// Leaders get only the people in their tree. change_log is admin-only, so this reads with the service client.
export async function hierarchyChanges(tree: string[] | null) {
  const db = createAdminClient();
  let q = db.from("change_log").select("id, row_id, label, actor_name, at, changed, diff").eq("table_name", "profiles").eq("action", "update").overlaps("changed", CHANGE_FIELDS).order("id", { ascending: false }).limit(30);
  if (tree) q = q.in("row_id", tree.length ? tree : ["00000000-0000-0000-0000-000000000000"]);
  const { data: rows } = await q;
  const ids = [...new Set((rows ?? []).flatMap((r) => [r.row_id, ...Object.values((r.diff ?? {}) as Record<string, unknown[]>).flat()]).filter((v): v is string => typeof v === "string" && UUID.test(v)))];
  const [{ data: ps }, { data: ds }] = ids.length ? await Promise.all([db.from("profiles").select("id, full_name, email").in("id", ids), db.from("departments").select("id, name").in("id", ids)]) : [{ data: [] }, { data: [] }];
  const nm = (v: unknown) => { const p = ps?.find((x) => x.id === v); return p ? p.full_name || p.email || "someone" : (ds?.find((x) => x.id === v)?.name ?? null); };
  const say = (k: string, d?: unknown[]) => {
    if (!d) return ({ reports_to: "reporting line changed", sales_level: "level changed", role: "role changed", department_id: "department changed", designation: "designation changed" } as Record<string, string>)[k];
    const [a, b] = d as (string | null)[];
    if (k === "reports_to") return `reports to ${nm(a) ?? "Admin"} → ${nm(b) ?? "Admin"}`;
    if (k === "sales_level") return `${rank(b) > rank(a) ? "promoted" : "level"}: ${LEVELS[levelOf(a)]} → ${LEVELS[levelOf(b)]}`;
    if (k === "role") return `role: ${ROLE_NAME[a ?? ""] ?? a ?? "none"} → ${ROLE_NAME[b ?? ""] ?? b ?? "none"}`;
    if (k === "department_id") return `department: ${nm(a) ?? "none"} → ${nm(b) ?? "none"}`;
    return `designation: ${a || "none"} → ${b || "none"}`;
  };
  return (rows ?? []).map((r) => ({ id: r.id, who: nm(r.row_id) ?? r.label ?? "Someone", by: r.actor_name ?? "System", at: r.at,
    what: r.changed.filter((c) => CHANGE_FIELDS.includes(c)).map((c) => say(c, ((r.diff ?? {}) as Record<string, unknown[]>)[c])) }));
}

const Changes = ({ rows, admin }: { rows: Awaited<ReturnType<typeof hierarchyChanges>>; admin: boolean }) => (
  <section id="changes" className="card mt-6 scroll-mt-6">
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h2 className="font-bold text-navy">Reporting changes</h2>
      {admin ? <a className="text-sm text-brand-600 underline" href="/admin/history?t=profiles">All account changes</a> : null}</div>
    {rows.length ? <ol className="divide-y divide-line text-sm">{rows.map((r) => (
      <li key={r.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2"><span><b>{r.who}</b> · {r.what.join(" · ")}</span><span className="text-xs text-slate-500">by {r.by} · {when(r.at)}</span></li>))}</ol>
      : <p className="muted text-sm">No changes to reporting lines, levels, roles or departments yet.</p>}
    <p className="muted mt-3 text-xs">Names show for changes from 24 Dec 2026; older ones say only what changed.</p>
  </section>
);

// Org chart page body. Admin (tree = null): the whole company, grouped by department, with each salesperson's month.
// A sales leader: their own tree, plus the managers above them as names only (for the "reports to" chain).
// Callers check access first: this reads with the service client.
export default async function OrgChart({ tree, viewer, sp }: { tree: string[] | null; viewer?: string; sp?: { ok?: string; error?: string; moved?: string } }) {
  const month = monthOf();
  const [rows, { away, wfh }, assign, changes, { data: vac0 }] = await Promise.all([monthStats(month), awayToday(), getAssignment(true), hierarchyChanges(tree),
    createAdminClient().from("vacancies").select("id, title, sales_level, department_id, reports_to, note").order("created_at")]);
  // "No new leads": a BDA or Team Leader left out of auto-assign (managers above them don't work leads)
  const avail = (id: string, level: string | null) => ({ onLeave: away.has(id), until: away.get(id) ?? null, wfh: wfh.has(id), noLeads: (level === "bda" || level === "tl") && assign.mode !== "off" && !assign.members.includes(id) });
  const vacancies: OrgVacancy[] = (vac0 ?? []).filter((v) => !tree || (!!v.reports_to && tree.includes(v.reports_to)))
    .map((v) => ({ id: v.id, title: v.title, level: v.sales_level ? levelOf(v.sales_level) : null, reportsTo: v.reports_to, dept: v.department_id, note: v.note }));
  const onLeave = (ids: string[]) => ids.filter((id) => away.has(id)).length;
  const zero = { leads: 0, won: 0, collected: 0, target: 0 };
  const stats = (id: string) => { const r = rows.find((x) => x.id === id); return r ? { leads: r.leads, won: r.won, collected: r.collected, target: r.targetRevenue } : zero; };

  if (!tree) {
    const db = createAdminClient();
    const [{ data: staff }, { data: deps }] = await Promise.all([
      db.from("profiles").select("id, full_name, email, phone, role, created_at, reports_to, on_leave, sales_level, employee_code, department_id, designation, joined_on, employment_type, employment_status")
        .in("role", [...STAFF_ROLES]).eq("is_demo", false).order("full_name"),
      db.from("departments").select("id, name, head_id").order("sort_order").order("name"),
    ]);
    const all = staff ?? [];
    const nameOf = (id: string | null) => { const p = all.find((s) => s.id === id); return p ? p.full_name || p.email || "-" : null; };
    // admins sit at the top of the chart; everyone else is a node
    const nodes: OrgNode[] = all.filter((s) => s.role !== "admin").map((s) => ({
      id: s.id, name: s.full_name || s.email || "-", email: s.email ?? "", phone: s.phone ?? "", since: s.joined_on ?? s.created_at, role: s.role,
      level: s.role === "counsellor" ? levelOf(s.sales_level) : undefined, title: s.designation ?? "", dept: s.department_id, code: s.employee_code ?? "",
      kind: `${EMPLOYMENT_TYPES[s.employment_type as keyof typeof EMPLOYMENT_TYPES] ?? ""} · ${EMPLOYMENT_STATUS[s.employment_status as keyof typeof EMPLOYMENT_STATUS] ?? ""}`,
      heads: (deps ?? []).filter((d) => d.head_id === s.id).map((d) => d.name), reportsTo: s.reports_to, ...avail(s.id, s.role === "counsellor" ? levelOf(s.sales_level) : null), ...stats(s.id),
    }));
    const depts: OrgDept[] = (deps ?? []).map((d) => ({ id: d.id, name: d.name, head: nameOf(d.head_id) }));
    const counts = depts.map((d) => [d.name, nodes.filter((n) => n.dept === d.id).length] as const).filter(([, n]) => n);
    const { jobs } = await getContent(), onCareers = (t: string) => jobs.some((j) => j.title.trim().toLowerCase() === t.trim().toLowerCase());
    const out = onLeave(nodes.map((n) => n.id)), where = (v: OrgVacancy) => v.reportsTo ? `reports to ${nameOf(v.reportsTo) ?? "someone"}` : depts.find((d) => d.id === v.dept)?.name ?? "No department";
    return (
      <>
        <PageTitle title="Org chart" sub={nodes.length ? [`${nodes.length} ${nodes.length === 1 ? "person" : "people"}`, ...counts.map(([d, n]) => `${n} in ${d}`), out ? `${out} on leave today` : "", vacancies.length ? `${vacancies.length} vacant` : ""].filter(Boolean).join(" · ") : "No one on the team yet"} />
        <Flash ok={sp?.ok} error={sp?.error} />
        <OrgTree key={sp?.moved ? `${sp.moved}:${sp.ok ?? sp.error}` : undefined} focus={sp?.moved} nodes={nodes} month={monthRange(month).label} depts={depts} vacancies={vacancies} admins={all.filter((s) => s.role === "admin").map((s) => s.full_name || s.email || "-")} />
        <section id="vacancies" className="card mt-6 scroll-mt-6 space-y-4">
          <h2 className="font-bold text-navy">Vacant positions</h2>
          {vacancies.length ? <ul className="divide-y divide-line text-sm">{vacancies.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <span><b>{v.title}</b>{v.level && LEVELS[v.level] !== v.title ? ` · ${LEVELS[v.level]}` : ""} · {where(v)}{v.note ? <span className="text-slate-500"> · {v.note}</span> : null}</span>
              <span className="flex flex-wrap items-center gap-3">{onCareers(v.title) ? <a className="pill bg-emerald-50 text-emerald-700" href="/careers" target="_blank" rel="noopener">On the Careers page</a>
                : <form action={postVacancy}><input type="hidden" name="id" value={v.id} /><button className="text-brand-600 underline">Post on the Careers page</button></form>}
                {([["filled", "Filled"], ["", "Remove"]] as const).map(([f, l]) => <form key={l} action={removeVacancy}><input type="hidden" name="id" value={v.id} />{f ? <input type="hidden" name="filled" value="1" /> : null}
                <button className={f ? "font-semibold text-emerald-700 underline" : "text-red-600 underline"}>{l}</button></form>)}</span>
            </li>))}</ul> : <p className="muted text-sm">No vacant positions. Add one to show it on the chart under the person it will report to.</p>}
          {vacancies.length ? <p className="muted text-xs">Filling or removing the last open position with a title also takes its job off the Careers page.</p> : null}
          <form action={addVacancy} className="grid gap-3 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-5">
            <label className="block"><span className="label">Position</span><input className="input" name="title" required maxLength={80} placeholder="e.g. BDA" /></label>
            <label className="block"><span className="label">Sales level</span><select className="input" name="sales_level" defaultValue=""><option value="">Not a sales role</option>{Object.entries(LEVELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className="block"><span className="label">Reports to</span><select className="input" name="reports_to" defaultValue=""><option value="">Admin / no one yet</option>{nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select></label>
            <label className="block"><span className="label">Department</span><select className="input" name="department_id" defaultValue=""><option value="">None</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
            <label className="block"><span className="label">Note (optional)</span><input className="input" name="note" maxLength={300} placeholder="e.g. Hyderabad, from January" /></label>
            <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-5"><button className="btn">Add vacant position</button>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="post" /> Also post it on the Careers page</label></div>
          </form>
        </section>
        <Changes rows={changes} admin />
      </>
    );
  }

  const node = (r: (typeof rows)[number], outside = false): OrgNode => ({
    id: r.id, name: r.name, email: outside ? "" : r.email, phone: outside ? "" : r.phone, since: r.since, role: "counsellor", level: r.level, reportsTo: r.reportsTo,
    ...(outside ? { onLeave: false } : avail(r.id, r.level)), ...(outside ? zero : stats(r.id)), outside,
  });
  const above: OrgNode[] = [];
  for (let p = rows.find((r) => r.id === viewer)?.reportsTo, n = 0; p && n < 10; n++) { // managers above the viewer
    const r = rows.find((x) => x.id === p); if (!r || tree.includes(r.id)) break;
    above.push(node(r, true)); p = r.reportsTo;
  }
  const nodes = [...rows.filter((r) => tree.includes(r.id)).map((r) => node(r)), ...above];
  const counts = nodes.filter((n) => !n.outside).reduce<Record<string, number>>((a, n) => ({ ...a, [n.level!]: (a[n.level!] ?? 0) + 1 }), {});
  const out = onLeave(nodes.filter((n) => !n.outside).map((n) => n.id));
  return (
    <>
      <PageTitle title="Org chart" sub={[...[["sm", "Sales Manager"], ["stl", "Senior Team Leader"], ["tl", "Team Leader"], ["bda", "BDA"]].filter(([k]) => counts[k]).map(([k, l]) => `${counts[k]} ${l}${counts[k] === 1 ? "" : "s"}`), out ? `${out} on leave today` : "", vacancies.length ? `${vacancies.length} vacant` : ""].filter(Boolean).join(" · ") || "No salespeople yet"} />
      <OrgTree nodes={nodes} month={monthRange(month).label} vacancies={vacancies} />
      <Changes rows={changes} admin={false} />
    </>
  );
}
