import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { saveEmployee } from "@/app/actions/admin";
import { Flash, PageTitle, day } from "@/components/app/ui";
import { EMPLOYMENT_STATUS, EMPLOYMENT_TYPES, ROLE_LABEL } from "@/lib/org";
import { LEVELS, levelOf } from "@/lib/sales-team";
import { STAFF_ROLES } from "@/lib/hr";
import { getSession } from "@/lib/auth";
import StaffDocs from "./StaffDocs";
import Salary from "./Salary";
import Joining from "./Joining";
import { ReviewBody } from "./MyReviews";
import { hierarchyChanges } from "../sales/OrgChart";
import { niceDay, PLAN_STATUS } from "@/lib/hr";
import { Status, when } from "@/components/app/ui";

// Employee details form, for admins (Team → a name) and HR (Employees → a name). Only admins set "reports to":
// it decides whose leads and leave a manager sees.
export default async function Employee({ id, sp, base, isAdmin }: { id: string; sp: { ok?: string; error?: string; s?: string }; base: "/admin/team" | "/hr/employees"; isAdmin: boolean }) {
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sb = await createClient();
  const [{ data: staff }, { data: depts }] = await Promise.all([
    sb.from("profiles").select("id, full_name, email, phone, role, created_at, sales_level, reports_to, employee_code, department_id, designation, joined_on, employment_type, employment_status, work_location, date_of_birth, city, address, emergency_name, emergency_relation, emergency_phone").in("role", [...STAFF_ROLES]).order("full_name"),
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
      {sp.s ? null : <Flash ok={sp.ok} error={sp.error} />}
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
          <label className="block"><span className="label">Work location</span><input className="input" name="work_location" defaultValue={p.work_location ?? ""} maxLength={80} placeholder="e.g. Hyderabad office, Remote" /></label>
          {p.role === "counsellor" || !isAdmin ? <div><span className="label">Reports to</span><p className="text-sm">{p.role === "admin" ? "Top of the organisation" : boss ? name(boss) : "Admin"}{!isAdmin ? <span className="text-slate-500"> · set by an admin</span> : p.role === "counsellor" ? <> · <Link href="/admin/team#sales" className="text-brand-600 underline">change in Sales hierarchy</Link></> : null}</p></div>
            : p.role === "admin" ? <div><span className="label">Reports to</span><p className="text-sm text-slate-600">Top of the organisation</p></div>
            : <label className="block"><span className="label">Reports to</span><select className="input" name="reports_to" defaultValue={p.reports_to ?? ""}><option value="">Admin</option>{bosses.map((b) => <option key={b.id} value={b.id}>{name(b)} · {b.designation || (b.role === "counsellor" ? LEVELS[levelOf(b.sales_level)] : ROLE_LABEL[b.role])}</option>)}</select></label>}
        </div>
        <h2 className="border-t border-line pt-4 font-bold text-navy">Personal details</h2>
        <p className="muted -mt-2 text-sm">They can also fill these in themselves on My HR.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="label">Phone</span><input className="input" name="phone" type="tel" defaultValue={p.phone ?? ""} maxLength={20} /></label>
          <label className="block"><span className="label">Date of birth</span><input className="input" name="date_of_birth" type="date" defaultValue={p.date_of_birth ?? ""} /></label>
          <label className="block"><span className="label">City</span><input className="input" name="city" defaultValue={p.city ?? ""} maxLength={80} /></label>
          <label className="block sm:col-span-2"><span className="label">Address</span><textarea className="input min-h-16" name="address" defaultValue={p.address ?? ""} maxLength={300} /></label>
          <label className="block"><span className="label">Emergency contact</span><input className="input" name="emergency_name" defaultValue={p.emergency_name ?? ""} maxLength={80} placeholder="Name" /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="label">Relation</span><input className="input" name="emergency_relation" defaultValue={p.emergency_relation ?? ""} maxLength={40} placeholder="e.g. Father" /></label>
            <label className="block"><span className="label">Their phone</span><input className="input" name="emergency_phone" type="tel" defaultValue={p.emergency_phone ?? ""} maxLength={20} /></label>
          </div>
        </div>
        <button className="btn">Save</button>
      </form>
      <Joining id={p.id} base={base} />
      <StaffDocs userId={p.id} me={(await getSession()).user?.id ?? ""} isHr back={`${base}/${p.id}`} flash={sp.s === "documents" ? <Flash ok={sp.ok} error={sp.error} /> : null} />
      <Salary userId={p.id} back={`${base}/${p.id}`} flash={sp.s === "salary" ? <Flash ok={sp.ok} error={sp.error} /> : null} />
      <Career id={p.id} joined={p.joined_on} />
    </>
  );
}

// Career: promotions and changes to role, level, department and reporting line (from the history), reviews, improvement plans and recognition.
async function Career({ id, joined }: { id: string; joined: string | null }) {
  const sb = await createClient();
  const [changes, { data: reviews }, { data: plans }, { data: kudos }] = await Promise.all([
    hierarchyChanges([id]),
    sb.from("reviews").select("*").eq("user_id", id).order("created_at", { ascending: false }),
    sb.from("improvement_plans").select("*").eq("user_id", id).order("starts_on", { ascending: false }),
    sb.from("recognitions").select("*").eq("user_id", id).order("created_at", { ascending: false }),
  ]);
  return (
    <section id="career" className="card mt-6 scroll-mt-6">
      <h2 className="font-bold text-navy">Career</h2>
      <div className="mt-3 grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-600">Promotions and changes</h3>
          <ol className="mt-1 divide-y divide-line text-sm">
            {changes.map((c) => <li key={c.id} className="py-1.5">{c.what.join(" · ")}<span className="block text-xs text-slate-500">by {c.by} · {when(c.at)}</span></li>)}
            {joined ? <li className="py-1.5">Joined<span className="block text-xs text-slate-500">{niceDay(joined)}</span></li> : null}
          </ol>
          {!changes.length && !joined ? <p className="muted text-sm">No changes yet.</p> : null}
          {kudos?.length ? <><h3 className="mt-4 text-sm font-semibold text-slate-600">Recognition</h3>
            <ul className="mt-1 space-y-1 text-sm">{kudos.map((k) => <li key={k.id}><b>{k.title}</b>{k.note ? ` · ${k.note}` : ""} <span className="text-xs text-slate-500">· {when(k.created_at)}</span></li>)}</ul></> : null}
          {plans?.length ? <><h3 className="mt-4 text-sm font-semibold text-slate-600">Improvement plans</h3>
            <ul className="mt-1 space-y-1 text-sm">{plans.map((p) => <li key={p.id}>{niceDay(p.starts_on)} to {niceDay(p.ends_on)} <Status s={PLAN_STATUS[p.status][1]} label={PLAN_STATUS[p.status][0]} />{p.outcome ? ` · ${p.outcome}` : ""}</li>)}</ul></> : null}
        </div>
        <div>
          <h3 className="text-sm font-semibold text-slate-600">Reviews</h3>
          {reviews?.length ? <div className="mt-1 divide-y divide-line">{reviews.map((r) => (
            <details key={r.id} className="py-2"><summary className="cursor-pointer text-sm"><b>{r.period}</b> · {r.status === "done" ? `rated ${r.manager_rating}/5` : r.status === "self" ? "self-assessment due" : "with the manager"}</summary>
              <div className="mt-2"><ReviewBody r={r} /></div></details>))}</div> : <p className="muted mt-1 text-sm">No reviews yet. Start them under Reviews.</p>}
        </div>
      </div>
    </section>
  );
}
