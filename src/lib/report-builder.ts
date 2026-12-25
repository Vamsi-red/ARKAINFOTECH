// Custom report builder (Admin → Reports → Builder): pick a source and dates, then list rows or group by one field
// with a count and totals. Pure: the server part (report-data.ts) fetches rows already flattened to these field keys.
export type Val = string | number | null;
export type Row = Record<string, Val>;
type Field = { label: string; money?: true; num?: true; group?: true };
type Source = { label: string; date: string; fields: Record<string, Field> };

const day = (label: string): Field => ({ label, group: true }), month: Field = { label: "Month", group: true };
const g = (label: string): Field => ({ label, group: true }), t = (label: string): Field => ({ label }), money = (label: string): Field => ({ label, money: true });

export const SOURCES = {
  leads: { label: "Leads", date: "Enquired on", fields: {
    day: day("Enquired on"), month, lead_no: t("Lead no."), name: t("Name"), phone: t("Phone"), course: g("Course"), source: g("Source"), status: g("Status"),
    owner: g("Salesperson"), priority: g("Priority"), college: g("College"), lost_reason: g("Lost reason"), expected: money("Expected fee") } },
  enrolments: { label: "Enrolments", date: "Enrolled on", fields: {
    day: day("Enrolled on"), month, student: t("Student"), course: g("Course"), batch: g("Batch"), status: g("Status"), source: g("How they joined"), completed: g("Completed") } },
  payments: { label: "Payments", date: "Date", fields: {
    day: day("Date"), month, receipt: t("Receipt"), student: t("Student"), course: g("Course"), method: g("Method"), status: g("Status"),
    amount: money("Amount"), gst: money("GST in it") } },
  expenses: { label: "Expenses", date: "Spent on", fields: {
    day: day("Spent on"), month, category: g("Category"), payee: g("Paid to"), vendor: g("Vendor"), description: t("What for"), status: g("Status"), paid_via: g("Paid by"),
    amount: money("Amount"), gst: money("GST in it") } },
  attendance: { label: "Team attendance", date: "Day", fields: {
    day: day("Day"), month, person: g("Person"), department: g("Department"), place: g("Office or home"), check_in: t("In"), check_out: t("Out"), hours: { label: "Hours worked", num: true } } },
  tasks: { label: "Tasks", date: "Created on", fields: {
    day: day("Created on"), month, title: t("Task"), assignee: g("Given to"), created_by: g("Given by"), project: g("Project"), status: g("Status"), priority: g("Priority"),
    due: t("Due"), done: t("Done on") } },
  team: { label: "Team", date: "Joined on", fields: {
    name: t("Name"), email: t("Email"), role: g("Role"), department: g("Department"), designation: g("Designation"), type: g("Employment type"), status: g("Status"), day: day("Joined on"), month } },
} satisfies Record<string, Source>;
export type SourceKey = keyof typeof SOURCES;
const fieldsOf = (s: SourceKey) => SOURCES[s].fields as Record<string, Field>;

export type Spec = { source: SourceKey; from: string; to: string; group: string; cols: string[]; f: string; v: string };
type Q = Record<string, string | string[] | undefined>;
const one = (q: Q, k: string) => { const x = q[k]; return (Array.isArray(x) ? x[0] : x) ?? ""; };
const isDay = (s: string) => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s);

// Read the choices from the address (?src=&from=&to=&g=&c=&c=&f=&v=); anything unknown falls back to a sensible default.
export function readSpec(q: Q): Spec {
  const src = one(q, "src"), source = (src in SOURCES ? src : "leads") as SourceKey, fields = fieldsOf(source);
  const from = isDay(one(q, "from")) ? one(q, "from") : "", to = isDay(one(q, "to")) ? one(q, "to") : "";
  const gk = one(q, "g"), group = fields[gk]?.group ? gk : "";
  const asked = [q.c ?? []].flat().filter((c) => c in fields), cols = asked.length ? [...new Set(asked)] : Object.keys(fields).filter((k) => k !== "month");
  const fk = one(q, "f"), f = fields[fk]?.group ? fk : "";
  return { source, from: from && to && from > to ? to : from, to: from && to && from > to ? from : to, group, cols, f, v: f ? one(q, "v").slice(0, 120) : "" };
}
// An address query (repeated keys kept) in the shape readSpec takes.
export const fromQuery = (p: URLSearchParams): Q => Object.fromEntries([...new Set(p.keys())].map((k) => [k, p.getAll(k)]));
// The same choices back as an address query (for saved reports and downloads).
export function specQuery(s: Spec) {
  const p = new URLSearchParams({ src: s.source });
  for (const [k, v] of [["from", s.from], ["to", s.to], ["g", s.group], ["f", s.f], ["v", s.v]]) if (v) p.set(k, v);
  if (!s.group) for (const c of s.cols) p.append("c", c);
  return p.toString();
}

export type Col = { key: string; label: string; money?: boolean; num?: boolean };
export type Result = { cols: Col[]; rows: Val[][]; total: Val[] | null; matched: number };
const str = (v: Val) => (v === null || v === undefined ? "" : String(v));

// Filter by one field, then either the chosen columns row by row, or one row per value of the group field with
// a count and the totals of every amount (biggest count first; days and months in date order).
export function build(rows: Row[], s: Spec): Result {
  const fields = fieldsOf(s.source), kept = s.f ? rows.filter((r) => str(r[s.f]) === s.v) : rows;
  if (!s.group) {
    const cols = s.cols.map((k) => ({ key: k, label: fields[k].label, money: fields[k].money, num: fields[k].num }));
    return { cols, rows: kept.map((r) => s.cols.map((k) => r[k] ?? null)), total: null, matched: kept.length };
  }
  const sums = Object.entries(fields).filter(([, x]) => x.money || x.num).map(([k, x]) => ({ key: k, label: x.label, money: x.money, num: x.num }));
  const by = new Map<string, { n: number; s: number[] }>();
  for (const r of kept) {
    const k = str(r[s.group]) || "(blank)", e = by.get(k) ?? { n: 0, s: sums.map(() => 0) };
    e.n++; sums.forEach((c, i) => { e.s[i] += Number(r[c.key]) || 0; }); by.set(k, e);
  }
  const dated = s.group === "day" || s.group === "month";
  const out = [...by.entries()].sort((a, b) => (dated ? a[0].localeCompare(b[0]) : b[1].n - a[1].n || a[0].localeCompare(b[0])));
  const round = (x: number, c: Col) => (c.num ? Math.round(x * 10) / 10 : x);
  return {
    cols: [{ key: s.group, label: fields[s.group].label }, { key: "count", label: "Count", num: true }, ...sums],
    rows: out.map(([k, e]) => [k, e.n, ...e.s.map((x, i) => round(x, sums[i]))]),
    total: ["Total", kept.length, ...sums.map((c, i) => round(out.reduce((a, [, e]) => a + e.s[i], 0), c))],
    matched: kept.length,
  };
}
