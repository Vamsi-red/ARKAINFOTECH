import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { saveEmployee } from "@/app/actions/admin";
import { Flash, PageTitle, day } from "@/components/app/ui";
import { EMPLOYMENT_STATUS, EMPLOYMENT_TYPES, ROLE_LABEL } from "@/lib/org";
import { LEVELS, levelOf } from "@/lib/sales-team";
import { STAFF_ROLES } from "@/lib/hr";

// Employee details form, for admins (Team → a name) and HR (Employees → a name). Only admins set "reports to":
// it decides whose leads and leave a manager sees.
export default async function Employee({ id, sp, base, isAdmin }: { id: string; sp: { ok?: string; error?: string }; base: "/admin/team" | "/hr/employees"; isAdmin: boolean }) {
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sb = await createClient();
  const [{ data: staff }, { data: depts }] = await Promise.all([
    sb.from("profiles").select("id, full_name, email, phone, role, created_at, sales_level, reports_to, employee_code, department_id, designation, joined_on, employment_type, employment_status").in("role", [...STAFF_ROLES]).order("full_name"),
    sb.from("departments").select("id, name").order("sort_order").order("name"),
  ]);
  const all = staff ?? [], p = all.find((s) => s.id === id);
  if (!p) notFound();
  const name = (s: { full_name: string; email: string | null }) => s.full_name || s.email || "-";
  // who they may report to: anyone on the team but themselves and the people under them
  const under = new Set([id]);
  for (let grew = true; grew;) { grew = false; for (const s of all) if (s.reports_to && under.has(s.reports_to) && !under.has(s.id)) { under.add(s.id); grew = true; } }
  const bosses = all.filter((s) => !under.has(s.id) && s.role !== "admin"); // admins are the top: "Admin"
  const designations = [...new Set(all.map((s) => s.designation).filter(Boolean))].sort();
  const boss = all.find((s) => s.id === p.reports_to);

  return (
    <>
      <p className="mb-2 text-sm"><Link href={base} className="text-brand-600 underline">← {isAdmin && base === "/admin/team" ? "Team" : "Employees"}</Link></p>
      <PageTitle title={name(p)} sub={<>{p.email}{p.phone ? ` · ${p.phone}` : ""} · {ROLE_LABEL[p.role]}{p.role === "counsellor" ? ` · ${LEVELS[levelOf(p.sales_level)]}` : ""} · account since {day(p.created_at)}{isAdmin ? <> · <a className="underline" href={`/admin/history?who=${p.id}`}>Activity history</a></> : null}</>} />
      <Flash ok={sp.ok} error={sp.error} />
      <form action={saveEmployee} className="card max-w-3xl space-y-4">
        <input type="hidden" name="id" value={p.id} /><input type="hidden" name="base" value={base} />
        <h2 className="font-bold text-navy">Employee details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="label">Employee ID</span><input className="input" name="employee_code" defaultValue={p.employee_code ?? ""} required maxLength={20} pattern="[A-Za-z0-9\-]+" /></label>
          <label className="block"><span className="label">Department</span><select className="input" name="department_id" defaultValue={p.department_id ?? ""}><option value="">None</option>{(depts ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
          <label className="block"><span className="label">Designation</span><input className="input" name="designation" defaultValue={p.designation ?? ""} maxLength={80} list="designations" placeholder="e.g. Senior Trainer" />
            <datalist id="designations">{designations.map((d) => <option key={d} value={d!} />)}</datalist></label>
          <label className="block"><span className="label">Joined on</span><input className="input" type="date" name="joined_on" defaultValue={p.joined_on ?? ""} /></label>
          <label className="block"><span className="label">Employment type</span><select className="input" name="employment_type" defaultValue={p.employment_type}>{Object.entries(EMPLOYMENT_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="block"><span className="label">Status</span><select className="input" name="employment_status" defaultValue={p.employment_status}>{Object.entries(EMPLOYMENT_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          {p.role === "counsellor" || !isAdmin ? <div><span className="label">Reports to</span><p className="text-sm">{p.role === "admin" ? "Top of the organisation" : boss ? name(boss) : "Admin"}{!isAdmin ? <span className="text-slate-500"> · set by an admin</span> : p.role === "counsellor" ? <> · <Link href="/admin/team#sales" className="text-brand-600 underline">change in Sales hierarchy</Link></> : null}</p></div>
            : p.role === "admin" ? <div><span className="label">Reports to</span><p className="text-sm text-slate-600">Top of the organisation</p></div>
            : <label className="block"><span className="label">Reports to</span><select className="input" name="reports_to" defaultValue={p.reports_to ?? ""}><option value="">Admin</option>{bosses.map((b) => <option key={b.id} value={b.id}>{name(b)} · {b.designation || (b.role === "counsellor" ? LEVELS[levelOf(b.sales_level)] : ROLE_LABEL[b.role])}</option>)}</select></label>}
        </div>
        <button className="btn">Save</button>
      </form>
    </>
  );
}
