import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { sheet } from "@/lib/sheet";
import { SOURCES, build, fromQuery, readSpec } from "@/lib/report-builder";
import { loadRows } from "@/lib/report-data";

// Admins: the report builder's table as CSV or Excel (?format=xlsx), every row, amounts in rupees.
export async function GET(req: NextRequest) {
  const { profile } = await getSession();
  if (profile?.role !== "admin") return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const spec = readSpec(fromQuery(req.nextUrl.searchParams)), res = build(await loadRows(spec), spec);
  const out = (r: (string | number | null)[]) => r.map((v, i) => (res.cols[i].money && v !== null ? Number(v) / 100 : v));
  const name = `${SOURCES[spec.source].label.toLowerCase().replace(/\s+/g, "-")}${spec.group ? `-by-${spec.group}` : ""}${spec.from ? `-${spec.from}` : ""}${spec.to ? `-to-${spec.to}` : ""}`;
  return sheet(req, [res.cols.map((c) => (c.money ? `${c.label} (INR)` : c.label)), ...res.rows.map(out), ...(res.total ? [out(res.total)] : [])], name);
}
