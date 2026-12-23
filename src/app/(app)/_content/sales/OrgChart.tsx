import { monthOf, monthRange, monthStats } from "@/lib/sales-team";
import { PageTitle } from "@/components/app/ui";
import OrgTree, { type OrgNode } from "./OrgTree";

// Org chart page body. Admin: everyone (tree = null). A leader: their own tree, plus the managers above them
// as names only (for the "reports to" chain). Callers check access first: this reads with the service client.
export default async function OrgChart({ tree, viewer }: { tree: string[] | null; viewer?: string }) {
  const month = monthOf();
  const rows = await monthStats(month);
  const node = (r: (typeof rows)[number], outside = false): OrgNode => outside
    ? { id: r.id, name: r.name, email: "", phone: "", since: r.since, level: r.level, reportsTo: r.reportsTo, onLeave: false, leads: 0, won: 0, collected: 0, target: 0, outside }
    : { id: r.id, name: r.name, email: r.email, phone: r.phone, since: r.since, level: r.level, reportsTo: r.reportsTo, onLeave: r.onLeave, leads: r.leads, won: r.won, collected: r.collected, target: r.targetRevenue };
  const above: OrgNode[] = [];
  for (let p = rows.find((r) => r.id === viewer)?.reportsTo, n = 0; p && n < 10; n++) { // managers above the viewer
    const r = rows.find((x) => x.id === p); if (!r || (tree && tree.includes(r.id))) break;
    above.push(node(r, true)); p = r.reportsTo;
  }
  const nodes = [...rows.filter((r) => !tree || tree.includes(r.id)).map((r) => node(r)), ...above];
  const counts = nodes.filter((n) => !n.outside).reduce<Record<string, number>>((a, n) => ({ ...a, [n.level]: (a[n.level] ?? 0) + 1 }), {});
  return (
    <>
      <PageTitle title="Org chart" sub={`${[["sm", "Sales Manager"], ["stl", "Senior Team Leader"], ["tl", "Team Leader"], ["bda", "BDA"]].filter(([k]) => counts[k]).map(([k, l]) => `${counts[k]} ${l}${counts[k] === 1 ? "" : "s"}`).join(" · ") || "No salespeople yet"}`} />
      <OrgTree nodes={nodes} month={monthRange(month).label} />
    </>
  );
}
