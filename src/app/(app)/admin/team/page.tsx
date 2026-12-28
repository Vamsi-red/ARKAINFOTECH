import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { addManager, deleteDepartment, removeManager, saveAssignment, saveDepartment } from "@/app/actions/admin";
import { setMemberFlags } from "@/app/actions/sales";
import { getAssignment } from "@/lib/assign";
import { Flash, PageTitle, Status, day } from "@/components/app/ui";
import { LEVELS, LEVEL_ORDER, levelOf, rank } from "@/lib/sales-team";
import Confirm from "@/components/app/Confirm";
import { STAFF_ROLES } from "@/lib/hr";

export const metadata: Metadata = { title: "Team" };
const ROLE_TONE: Record<string, string> = { admin: "active", manager: "interested", counsellor: "contacted", trainer: "published", hr: "new" };

export default async function Team({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const sb = await createClient();
  const [{ data: staff }, { data: courses }, assign, { data: depts }] = await Promise.all([
    sb.from("profiles").select("id, full_name, email, role, created_at, sales_level, reports_to, on_leave, employee_code, department_id, designation, joined_on").in("role", [...STAFF_ROLES]).order("role").order("created_at"),
    sb.from("courses").select("id, title").eq("published", true).order("sort_order"),
    getAssignment(true),
    sb.from("departments").select("id, name, head_id").order("sort_order").order("name"),
  ]);
  const deptName = (id: string | null) => depts?.find((d) => d.id === id)?.name;
  const receivers = (staff ?? []).filter((s) => s.role === "admin" || s.role === "counsellor");
  const sales = (staff ?? []).filter((s) => s.role === "counsellor");
  const nameOf = (id: string | null) => { const p = sales.find((x) => x.id === id); return p ? p.full_name || p.email : "Admin"; };
  return (
    <>
      <PageTitle title="Team" sub="Admins see everything. Sales (counsellor accounts) see only their own leads and unassigned ones, plus their targets and incentives; in the sales hierarchy (BDA → Team Leader → Senior Team Leader → Sales Manager → Admin) each leader also sees everyone below them and approves their discounts. Trainers see only the batches they teach: classes, attendance, materials and assignments. Content managers edit courses, blog and website text, not leads or payments. HR keeps employee records, attendance, leave and holidays. Everyone on the team checks in and applies for leave from their own My HR page." />
      <Flash ok={sp.ok} error={sp.error} />
      <form action={addManager} className="card mb-6 flex flex-wrap items-end gap-3">
        <label className="block min-w-64 flex-1"><span className="label">Add a team member (their email)</span><input className="input" name="email" type="email" required placeholder="name@example.com" /></label>
        <label className="block min-w-48"><span className="label">Name (if they&apos;re new)</span><input className="input" name="full_name" maxLength={120} placeholder="For a new account" /></label>
        <label className="block"><span className="label">As</span><select className="input" name="role" defaultValue="counsellor"><option value="counsellor">Sales / counsellor (leads)</option><option value="trainer">Trainer (their batches)</option><option value="manager">Content manager</option><option value="hr">HR (attendance, leave, employee records)</option><option value="accounts">Accounts (payments, dues, expenses, refunds)</option><option value="placement">Placements (companies, openings, student applications)</option><option value="operations">Operations (departments, purchases, issues, documents)</option></select></label>
        <button className="btn">Add</button>
        <p className="muted w-full">If they already have an account (a student account too), it becomes a team account. If not, one is made and they&apos;re emailed how to sign in (Google, or Forgot password).</p>
      </form>
      <div className="card mb-8 overflow-x-auto p-0"><table className="table">
        <thead><tr><th>Name</th><th>ID</th><th>Department</th><th>Role</th><th>Joined</th><th></th></tr></thead>
        <tbody>{(staff ?? []).map((s) => (
          <tr key={s.id}><td><Link href={`/admin/team/${s.id}`} className="font-semibold text-navy hover:underline">{s.full_name || "-"}</Link><p className="muted">{s.email}</p></td>
            <td className="whitespace-nowrap text-sm">{s.employee_code ?? "-"}</td>
            <td className="text-sm">{deptName(s.department_id) ?? "-"}{s.designation ? <p className="text-xs text-slate-500">{s.designation}</p> : null}</td>
            <td><Status s={ROLE_TONE[s.role] ?? "new"} label={s.role === "counsellor" ? "sales" : s.role} />
              {s.role === "counsellor" ? <p className="mt-1 text-xs text-slate-500">{LEVELS[levelOf(s.sales_level)]} · reports to {nameOf(s.reports_to)}{s.on_leave ? " · On leave" : ""}</p> : null}</td><td className="whitespace-nowrap">{day(s.joined_on ?? s.created_at)}</td>
            <td className="space-y-1 text-sm"><Link href={`/admin/team/${s.id}`} className="block text-brand-600 underline">Details</Link>{s.role !== "admin" ? <form action={removeManager}><input type="hidden" name="id" value={s.id} /><Confirm message={`Remove ${s.email} from the team? They become a normal student account.`} className="text-sm text-red-600 underline">Remove</Confirm></form> : null}</td></tr>
        ))}</tbody></table></div>

      <section id="departments" className="card mb-8 scroll-mt-6 space-y-3">
        <div><h2 className="font-bold text-navy">Departments</h2><p className="muted text-sm">Pick each person&apos;s department on their Details page. The head is shown on the org chart.</p></div>
        <div className="divide-y divide-line">{(depts ?? []).map((d) => {
          const n = (staff ?? []).filter((s) => s.department_id === d.id).length;
          return <div key={d.id} className="flex flex-wrap items-end gap-3 py-3">
            <form action={saveDepartment} className="flex flex-1 flex-wrap items-end gap-3"><input type="hidden" name="id" value={d.id} />
              <label className="block min-w-40 flex-1"><span className="label">Name · {n} {n === 1 ? "person" : "people"}</span><input className="input !h-10" name="name" defaultValue={d.name} required maxLength={60} /></label>
              <label className="block"><span className="label">Head</span><select className="input !h-10 max-w-56" name="head_id" defaultValue={d.head_id ?? ""}><option value="">No head yet</option>{(staff ?? []).map((s) => <option key={s.id} value={s.id}>{s.full_name || s.email}</option>)}</select></label>
              <button className="btn-ghost !h-10">Save</button></form>
            <form action={deleteDepartment}><input type="hidden" name="id" value={d.id} /><Confirm message={`Delete ${d.name}?${n ? ` Its ${n} ${n === 1 ? "person" : "people"} will have no department.` : ""}`} className="h-10 text-sm text-red-600 underline">Delete</Confirm></form>
          </div>;
        })}</div>
        <form action={saveDepartment} className="flex flex-wrap items-end gap-3 border-t border-line pt-3">
          <label className="block min-w-40 flex-1"><span className="label">New department</span><input className="input !h-10" name="name" required maxLength={60} placeholder="e.g. Admissions" /></label>
          <button className="btn !h-10">Add</button></form>
      </section>

      {sales.length ? <section id="sales" className="card mb-8 scroll-mt-6 space-y-3">
        <div><h2 className="font-bold text-navy">Sales hierarchy</h2><p className="muted text-sm">BDA → Team Leader → Senior Team Leader → Sales Manager → Admin. Each person reports to someone at a higher level and sees their own leads plus everyone below them. A Sales Manager reports to Admin.</p></div>
        <div className="divide-y divide-line">{[...sales].sort((a, b) => rank(b.sales_level) - rank(a.sales_level) || (a.full_name || "").localeCompare(b.full_name || "")).map((s) => {
          const bosses = sales.filter((b) => b.id !== s.id && rank(b.sales_level) > rank(s.sales_level));
          return <form key={s.id} action={setMemberFlags} className="flex flex-wrap items-end gap-3 py-3"><input type="hidden" name="id" value={s.id} />
            <div className="min-w-48 flex-1"><p className="font-semibold">{s.full_name || "-"}</p><p className="muted text-xs">{s.email}</p></div>
            <label className="block"><span className="label">Level</span><select className="input !h-10" name="level" defaultValue={levelOf(s.sales_level)}>{LEVEL_ORDER.map((l) => <option key={l} value={l}>{LEVELS[l]}</option>)}</select></label>
            <label className="block"><span className="label">Reports to</span><select className="input !h-10 max-w-56" name="reports_to" defaultValue={s.reports_to ?? ""}><option value="">Admin</option>{bosses.map((b) => <option key={b.id} value={b.id}>{b.full_name || b.email} · {LEVELS[levelOf(b.sales_level)]}</option>)}</select></label>
            <label className="flex h-10 items-center gap-1 text-sm"><input type="checkbox" name="on_leave" defaultChecked={s.on_leave} /> On leave</label>
            <button className="btn-ghost !h-10">Save</button></form>;
        })}</div>
        <p className="muted text-xs">After changing someone&apos;s level, save again to pick who they report to: the list shows only people at a higher level.</p>
      </section> : null}

      <form id="assign" action={saveAssignment} className="card scroll-mt-6 space-y-4">
        <div><h2 className="font-bold text-navy">Auto-assign new leads</h2><p className="muted text-sm">Applies to new enquiries, brochure downloads, checkout visits and CSV imports. Existing leads aren&apos;t changed.</p></div>
        <div className="grid gap-2 sm:grid-cols-3">{([["off", "Off", "Leads arrive unassigned; anyone can pick them up."], ["balanced", "Share evenly", "Each new lead goes to whoever has the fewest open leads."], ["by_course", "By course", "Pick a person per course; others are shared evenly."]] as const).map(([k, t, d]) => (
          <label key={k} className="flex cursor-pointer gap-2 rounded-xl p-3 ring-1 ring-line has-[:checked]:bg-mist has-[:checked]:ring-brand"><input type="radio" name="mode" value={k} defaultChecked={assign.mode === k} className="mt-1" /><span><b className="text-navy">{t}</b><span className="block text-xs text-slate-500">{d}</span></span></label>
        ))}</div>
        <fieldset><legend className="label">Who receives leads</legend>
          {receivers.length ? <div className="flex flex-wrap gap-3">{receivers.map((r) => (
            <label key={r.id} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm ring-1 ring-line"><input type="checkbox" name="members" value={r.id} defaultChecked={assign.members.includes(r.id)} />{r.full_name || r.email} <span className="text-xs text-slate-400">{r.role}</span></label>
          ))}</div> : <p className="muted text-sm">Add a counsellor above first.</p>}
        </fieldset>
        <fieldset><legend className="label">By course (only used with “By course”)</legend>
          <div className="grid gap-2 sm:grid-cols-2">{(courses ?? []).map((c) => (
            <label key={c.id} className="flex items-center justify-between gap-3 text-sm"><span>{c.title}</span>
              <select className="input !h-9 max-w-52" name={`course:${c.id}`} defaultValue={assign.courses[c.id] ?? ""}><option value="">Share evenly</option>{receivers.map((r) => <option key={r.id} value={r.id}>{r.full_name || r.email}</option>)}</select></label>
          ))}</div>
        </fieldset>
        <button className="btn">Save auto-assign</button>
      </form>
    </>
  );
}
