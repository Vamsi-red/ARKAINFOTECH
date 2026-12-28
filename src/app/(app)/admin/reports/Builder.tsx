import { SOURCES, build, readSpec, specQuery, type Col, type SourceKey, type Val } from "@/lib/report-builder";
import { loadRows } from "@/lib/report-data";
import { createAdminClient } from "@/lib/supabase/admin";
import { deleteReport, saveReport } from "@/app/actions/admin";
import { Downloads, Flash, paise } from "@/components/app/ui";

const SHOW = 500; // rows on screen; the download has them all
const daysAgo = (n: number) => new Date(Date.now() + 330 * 60_000 - n * 864e5).toISOString().slice(0, 10);
const cell = (v: Val, c: Col) => (v === null || v === "" ? "-" : c.money ? paise(Number(v)) : c.num && typeof v === "number" ? v.toLocaleString("en-IN") : String(v));
type Saved = { name: string; q: string }[];

// Admin → Reports → Builder: any list or count the fixed reports don't have, saved by name for next time.
export default async function Builder({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const fresh = !sp.src, spec = readSpec(fresh ? { ...sp, from: daysAgo(90) } : sp), src = SOURCES[spec.source], fields = Object.entries(src.fields) as [string, { label: string; group?: true }][];
  const [rows, { data: setting }] = await Promise.all([loadRows(spec), createAdminClient().from("admin_settings").select("value").eq("key", "saved_reports").maybeSingle()]);
  const res = build(rows, spec), saved = (Array.isArray(setting?.value) ? setting.value : []) as Saved, q = specQuery(spec);
  const groupable = fields.filter(([, f]) => f.group), one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  return (
    <div className="space-y-6">
      <Flash ok={one("ok")} error={one("error")} />
      {saved.length ? <section className="card"><h2 className="font-bold text-navy">Saved reports</h2>
        <ul className="mt-2 flex flex-wrap gap-2">{saved.map((r) => <li key={r.name} className="flex items-center gap-1 rounded-full py-1 pl-3 pr-1 text-sm ring-1 ring-line">
          <a className="font-semibold text-navy hover:underline" href={`/admin/reports?tab=builder&${r.q}`}>{r.name}</a>
          <form action={deleteReport}><input type="hidden" name="name" value={r.name} /><button className="rounded-full px-2 text-slate-400 hover:text-red-600" aria-label={`Delete ${r.name}`}>×</button></form></li>)}</ul>
      </section> : null}
      <section className="card">
        <nav className="flex flex-wrap gap-1.5" aria-label="Report on">{(Object.keys(SOURCES) as SourceKey[]).map((k) => (
          <a key={k} href={`/admin/reports?tab=builder&src=${k}${spec.from ? `&from=${spec.from}` : ""}${spec.to ? `&to=${spec.to}` : ""}`} aria-current={k === spec.source ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ${k === spec.source ? "bg-brand text-white ring-brand" : "text-slate-600 ring-line hover:bg-mist"}`}>{SOURCES[k].label}</a>))}</nav>
        <form action="/admin/reports" className="mt-4 space-y-4">
          <input type="hidden" name="tab" value="builder" /><input type="hidden" name="src" value={spec.source} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block"><span className="label">{src.date} from</span><input type="date" className="input" name="from" defaultValue={spec.from} /></label>
            <label className="block"><span className="label">to</span><input type="date" className="input" name="to" defaultValue={spec.to} /></label>
            <label className="block"><span className="label">Show</span><select className="input" name="g" defaultValue={spec.group}>
              <option value="">Each row</option>{groupable.map(([k, f]) => <option key={k} value={k}>Count by {f.label.toLowerCase()}</option>)}</select></label>
            <div className="grid grid-cols-2 gap-2"><label className="block"><span className="label">Only where</span><select className="input" name="f" defaultValue={spec.f}>
              <option value="">Everything</option>{groupable.map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}</select></label>
              <label className="block"><span className="label">is</span><input className="input" name="v" defaultValue={spec.v} placeholder="Exactly" /></label></div>
          </div>
          <fieldset><legend className="label">Columns (for each row)</legend>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1.5">{fields.map(([k, f]) => <label key={k} className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" name="c" value={k} defaultChecked={spec.cols.includes(k)} />{f.label}</label>)}</div></fieldset>
          <p className="muted text-xs">Leave both dates empty for all time. &quot;Only where&quot; matches the value exactly as it shows in the table.</p>
          <button className="btn">Show</button>
        </form>
      </section>
      <section className="card overflow-x-auto p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
          <h2 className="font-bold text-navy">{src.label}{spec.group ? ` by ${res.cols[0].label.toLowerCase()}` : ""}
            <span className="ml-2 text-sm font-normal text-slate-500">{res.matched.toLocaleString("en-IN")} {res.matched === 1 ? "row" : "rows"}{spec.from || spec.to ? ` · ${spec.from || "start"} to ${spec.to || "today"}` : " · all time"}</span></h2>
          <div className="flex flex-wrap gap-2"><Downloads href={`/admin/reports/builder/export?${q}`} /></div>
        </div>
        {res.rows.length ? <table className="table mt-3"><thead><tr>{res.cols.map((c) => <th key={c.key} className={c.money || c.num ? "text-right" : undefined}>{c.label}</th>)}</tr></thead>
          <tbody>{res.rows.slice(0, SHOW).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={res.cols[j].money || res.cols[j].num ? "text-right" : undefined}>{cell(v, res.cols[j])}</td>)}</tr>)}
            {res.total ? <tr className="font-semibold">{res.total.map((v, j) => <td key={j} className={res.cols[j].money || res.cols[j].num ? "text-right" : undefined}>{cell(v, res.cols[j])}</td>)}</tr> : null}</tbody></table>
          : <p className="muted p-5">Nothing matches. Try wider dates or remove the filter.</p>}
        {res.rows.length > SHOW ? <p className="muted px-5 pb-4 text-xs">The first {SHOW} rows are shown here; the CSV and Excel have all {res.rows.length.toLocaleString("en-IN")}.</p> : null}
        <form action={saveReport} className="flex flex-wrap items-end gap-2 border-t border-line px-5 py-4">
          <input type="hidden" name="q" value={q} />
          <label className="block"><span className="label">Save this report as</span><input className="input" name="name" required maxLength={60} placeholder="e.g. Leads by source this quarter" /></label>
          <button className="btn-ghost">Save</button>
        </form>
      </section>
    </div>
  );
}
