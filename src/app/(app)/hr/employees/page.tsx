import type { Metadata } from "next";
import Link from "next/link";
import { requireHr } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { day, PageTitle } from "@/components/app/ui";
import { EMPLOYMENT_STATUS, EMPLOYMENT_TYPES, ROLE_LABEL } from "@/lib/org";
import { STAFF_ROLES } from "@/lib/hr";

export const metadata: Metadata = { title: "Employees" };

export default async function Employees({ searchParams }: { searchParams: Promise<{ dept?: string; q?: string }> }) {
  await requireHr();
  const sp = await searchParams;
  const sb = await createClient();
  const [{ data: staff }, { data: depts }] = await Promise.all([
    sb.from("profiles").select("id, full_name, email, phone, role, employee_code, department_id, designation, joined_on, created_at, employment_type, employment_status, reports_to").in("role", [...STAFF_ROLES]).eq("is_demo", false).order("full_name"),
    sb.from("departments").select("id, name").order("sort_order").order("name"),
  ]);
  const all = staff ?? [];
  const words = (sp.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const rows = all.filter((p) => (!sp.dept || p.department_id === sp.dept) && words.every((w) => `${p.full_name} ${p.email} ${p.phone} ${p.employee_code} ${p.designation}`.toLowerCase().includes(w)));
  const name = (id: string | null) => { const p = all.find((x) => x.id === id); return p ? p.full_name || p.email : "Admin"; };
  return (
    <>
      <PageTitle title="Employees" sub={`${all.length} on the team. Click a name to edit their employee details. Roles and reporting lines are set by an admin.`}><a className="btn-ghost" href="/hr/assets">Assets</a><a className="btn-ghost" href="/hr/exits">Exits</a></PageTitle>
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <label className="block min-w-56 flex-1"><span className="label">Search</span><input className="input" name="q" defaultValue={sp.q} placeholder="Name, email, phone, ID or designation" /></label>
        <label className="block"><span className="label">Department</span><select className="input" name="dept" defaultValue={sp.dept ?? ""}><option value="">All</option>{(depts ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <button className="btn-ghost">Filter</button>
      </form>
      <div className="card overflow-x-auto p-0"><table className="table">
        <thead><tr><th>Name</th><th>ID</th><th>Department</th><th>Reports to</th><th>Joined</th><th>Type · status</th></tr></thead>
        <tbody>{rows.map((p) => (
          <tr key={p.id}><td><Link href={`/hr/employees/${p.id}`} className="font-semibold text-navy hover:underline">{p.full_name || "-"}</Link><p className="muted text-xs">{p.email}{p.phone ? ` · ${p.phone}` : ""}</p></td>
            <td className="whitespace-nowrap text-sm">{p.employee_code ?? "-"}</td>
            <td className="text-sm">{depts?.find((d) => d.id === p.department_id)?.name ?? "-"}<p className="text-xs text-slate-500">{p.designation || ROLE_LABEL[p.role]}</p></td>
            <td className="text-sm">{p.role === "admin" ? "-" : name(p.reports_to)}</td>
            <td className="whitespace-nowrap text-sm">{day(p.joined_on ?? p.created_at)}</td>
            <td className="text-sm">{EMPLOYMENT_TYPES[p.employment_type as keyof typeof EMPLOYMENT_TYPES]}<p className={`text-xs ${p.employment_status === "active" ? "text-slate-500" : "text-amber-700"}`}>{EMPLOYMENT_STATUS[p.employment_status as keyof typeof EMPLOYMENT_STATUS]}</p></td></tr>
        ))}</tbody></table>{rows.length ? null : <p className="muted p-5 text-sm">No one matches.</p>}</div>
    </>
  );
}
