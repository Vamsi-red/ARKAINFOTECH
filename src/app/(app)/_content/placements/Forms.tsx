import { saveCompany, saveOpening } from "@/app/actions/placement-cell";
import type { Database } from "@/lib/database.types";

type Company = Database["public"]["Tables"]["companies"]["Row"];
type Opening = Database["public"]["Tables"]["openings"]["Row"];

// The company form, here (add) and on a company's page (edit).
export function CompanyForm({ c }: { c?: Company }) {
  const f = (name: keyof Company, label: string, max: number, extra: Record<string, string> = {}) => (
    <label className="block"><span className="label">{label}</span><input className="input" name={name} maxLength={max} defaultValue={(c?.[name] as string | null) ?? ""} {...extra} /></label>);
  return (
    <form action={saveCompany} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {c ? <input type="hidden" name="id" value={c.id} /> : null}
      {f("name", "Company", 120, { required: "" })}{f("industry", "Industry", 60, { placeholder: "e.g. IT services, Cloud, Fintech" })}{f("city", "City", 60)}{f("website", "Website", 300, { type: "url", placeholder: "https://" })}
      {f("contact_name", "HR contact", 80)}{f("contact_role", "Their role", 80, { placeholder: "e.g. Talent acquisition lead" })}{f("contact_email", "Email", 120, { type: "email" })}{f("contact_phone", "Phone", 20, { type: "tel" })}
      <label className="block sm:col-span-2 lg:col-span-4"><span className="label">Notes</span><textarea className="input min-h-16" name="notes" maxLength={2000} defaultValue={c?.notes ?? ""} placeholder="How they hire, what they look for, the usual package…" /></label>
      <div><button className="btn">{c ? "Save" : "Add company"}</button></div>
    </form>
  );
}

// The opening form: on Openings and a company's page (add) and on the opening's page (edit).
export function OpeningForm({ o, companies, courses, company, back }: { o?: Opening; companies: { id: string; name: string }[]; courses: { id: string; title: string }[]; company?: string; back?: string }) {
  return (
    <form action={saveOpening} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {o ? <input type="hidden" name="id" value={o.id} /> : null}{back ? <input type="hidden" name="back" value={back} /> : null}
      <label className="block"><span className="label">Company</span><select className="input" name="company_id" required defaultValue={o?.company_id ?? company ?? ""}><option value="" disabled>Choose…</option>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="block"><span className="label">Role</span><input className="input" name="title" required maxLength={120} defaultValue={o?.title} placeholder="e.g. Junior DevOps Engineer" /></label>
      <label className="block"><span className="label">Type</span><select className="input" name="kind" defaultValue={o?.kind ?? "job"}><option value="job">Job</option><option value="internship">Internship</option></select></label>
      <label className="block"><span className="label">Positions</span><input className="input" type="number" name="positions" min={1} max={500} defaultValue={o?.positions ?? 1} /></label>
      <label className="block"><span className="label">Location</span><input className="input" name="location" maxLength={80} defaultValue={o?.location ?? ""} placeholder="e.g. Hyderabad, Remote" /></label>
      <label className="block"><span className="label">Package</span><input className="input" name="package" maxLength={60} defaultValue={o?.package ?? ""} placeholder="e.g. 3.5 to 5 LPA, ₹15,000 a month" /></label>
      <label className="block"><span className="label">Apply by (optional)</span><input className="input" type="date" name="apply_by" defaultValue={o?.apply_by ?? ""} /></label>
      {o ? <label className="block"><span className="label">Status</span><select className="input" name="status" defaultValue={o.status}><option value="open">Open: taking applications</option><option value="closed">Closed</option></select></label> : null}
      <label className="block sm:col-span-2 lg:col-span-4"><span className="label">Requirements</span><textarea className="input min-h-16" name="requirements" maxLength={2000} defaultValue={o?.requirements ?? ""} placeholder="Skills, qualification, year of passing, rounds…" /></label>
      <fieldset className="sm:col-span-2 lg:col-span-4"><legend className="label">For students of (none ticked: any course)</legend>
        <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">{courses.map((c) => <label key={c.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="courses" value={c.id} defaultChecked={o?.courses.includes(c.id)} />{c.title}</label>)}</div></fieldset>
      {!o ? <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="tell" defaultChecked /> Tell eligible students now (a bell, and an email each)</label> : null}
      <div className="self-end"><button className="btn">{o ? "Save" : "Add opening"}</button></div>
    </form>
  );
}
