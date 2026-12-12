"use client";
import { useState } from "react";
import { importLeads } from "@/app/actions/import";
import { mapHeaders, parseCsv } from "@/lib/csv";

// Read the file in the browser, show what we found, then send the text to the server.
export default function ImportForm({ courses }: { courses: { id: string; title: string }[] }) {
  const [csv, setCsv] = useState("");
  const [info, setInfo] = useState<{ rows: number; found: string[]; missing: string[]; sample: string[][] } | null>(null);
  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const text = await f.text();
    const rows = parseCsv(text), h = mapHeaders(rows[0] ?? []);
    setCsv(text);
    setInfo({ rows: Math.max(0, rows.length - 1), found: Object.entries(h).filter(([, i]) => i >= 0).map(([k]) => k), missing: ["name", "phone"].filter((k) => h[k as "name"] < 0), sample: rows.slice(0, 4) });
  }
  return (
    <form action={importLeads} className="card space-y-4">
      <input type="hidden" name="csv" value={csv} />
      <label className="block"><span className="label">CSV file</span><input className="input" type="file" accept=".csv,text/csv" onChange={onFile} required /></label>
      {info ? (
        <div className="rounded-xl bg-mist p-4 text-sm">
          <p><b>{info.rows}</b> rows found. Columns matched: {info.found.length ? info.found.join(", ") : "none"}.</p>
          {info.missing.length ? <p className="mt-1 font-semibold text-red-700">Missing: {info.missing.join(" and ")}. Rename those headings and choose the file again.</p> : null}
          <div className="mt-3 overflow-x-auto"><table className="table text-xs"><tbody>{info.sample.map((r, i) => <tr key={i} className={i === 0 ? "font-semibold" : ""}>{r.slice(0, 6).map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="label">Where are these leads from?</span><input className="input" name="channel" placeholder="e.g. college-visit, google-form, job-fair" maxLength={30} /></label>
        <label className="block"><span className="label">Course, if the file has no course column</span><select className="input" name="course_id" defaultValue=""><option value="">None / general</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      </div>
      <button className="btn" disabled={!info || info.missing.length > 0}>Import leads</button>
    </form>
  );
}
