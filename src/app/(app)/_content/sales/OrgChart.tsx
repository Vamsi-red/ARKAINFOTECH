import { levelOf, monthOf, monthRange, monthStats } from "@/lib/sales-team";
import { createAdminClient } from "@/lib/supabase/admin";
import { EMPLOYMENT_STATUS, EMPLOYMENT_TYPES } from "@/lib/org";
import { PageTitle } from "@/components/app/ui";
import { STAFF_ROLES } from "@/lib/hr";
import OrgTree, { type OrgDept, type OrgNode } from "./OrgTree";

// Org chart page body. Admin (tree = null): the whole company, grouped by department, with each salesperson's month.
// A sales leader: their own tree, plus the managers above them as names only (for the "reports to" chain).
// Callers check access first: this reads with the service client.
export default async function OrgChart({ tree, viewer }: { tree: string[] | null; viewer?: string }) {
  const month = monthOf();
  const rows = await monthStats(month);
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
      heads: (deps ?? []).filter((d) => d.head_id === s.id).map((d) => d.name), reportsTo: s.reports_to, onLeave: s.on_leave, ...stats(s.id),
    }));
    const depts: OrgDept[] = (deps ?? []).map((d) => ({ id: d.id, name: d.name, head: nameOf(d.head_id) }));
    const counts = depts.map((d) => [d.name, nodes.filter((n) => n.dept === d.id).length] as const).filter(([, n]) => n);
    return (
      <>
        <PageTitle title="Org chart" sub={nodes.length ? `${nodes.length} ${nodes.length === 1 ? "person" : "people"} · ${counts.map(([d, n]) => `${n} in ${d}`).join(" · ")}` : "No one on the team yet"} />
        <OrgTree nodes={nodes} month={monthRange(month).label} depts={depts} admins={all.filter((s) => s.role === "admin").map((s) => s.full_name || s.email || "-")} />
      </>
    );
  }

  const node = (r: (typeof rows)[number], outside = false): OrgNode => ({
    id: r.id, name: r.name, email: outside ? "" : r.email, phone: outside ? "" : r.phone, since: r.since, role: "counsellor", level: r.level, reportsTo: r.reportsTo,
    onLeave: outside ? false : r.onLeave, ...(outside ? zero : stats(r.id)), outside,
  });
  const above: OrgNode[] = [];
  for (let p = rows.find((r) => r.id === viewer)?.reportsTo, n = 0; p && n < 10; n++) { // managers above the viewer
    const r = rows.find((x) => x.id === p); if (!r || tree.includes(r.id)) break;
    above.push(node(r, true)); p = r.reportsTo;
  }
  const nodes = [...rows.filter((r) => tree.includes(r.id)).map((r) => node(r)), ...above];
  const counts = nodes.filter((n) => !n.outside).reduce<Record<string, number>>((a, n) => ({ ...a, [n.level!]: (a[n.level!] ?? 0) + 1 }), {});
  return (
    <>
      <PageTitle title="Org chart" sub={`${[["sm", "Sales Manager"], ["stl", "Senior Team Leader"], ["tl", "Team Leader"], ["bda", "BDA"]].filter(([k]) => counts[k]).map(([k, l]) => `${counts[k]} ${l}${counts[k] === 1 ? "" : "s"}`).join(" · ") || "No salespeople yet"}`} />
      <OrgTree nodes={nodes} month={monthRange(month).label} />
    </>
  );
}
