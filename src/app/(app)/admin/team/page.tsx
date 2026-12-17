import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addManager, removeManager, saveAssignment } from "@/app/actions/admin";
import { setMemberFlags } from "@/app/actions/sales";
import { getAssignment } from "@/lib/assign";
import { Flash, PageTitle, Status, day } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";

export const metadata: Metadata = { title: "Team" };
const ROLE_TONE: Record<string, string> = { admin: "active", manager: "interested", counsellor: "contacted", trainer: "published" };

export default async function Team({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const sb = await createClient();
  const [{ data: staff }, { data: courses }, assign] = await Promise.all([
    sb.from("profiles").select("id, full_name, email, role, created_at, is_team_lead, on_leave").in("role", ["admin", "manager", "counsellor", "trainer"]).order("role").order("created_at"),
    sb.from("courses").select("id, title").eq("published", true).order("sort_order"),
    getAssignment(true),
  ]);
  const receivers = (staff ?? []).filter((s) => s.role === "admin" || s.role === "counsellor");
  return (
    <>
      <PageTitle title="Team" sub="Admins see everything. Sales (counsellor accounts) see only their own leads and unassigned ones, plus their targets and incentives; a team lead sees the whole team and approves discounts. Trainers see only the batches they teach: classes, attendance, materials and assignments. Content managers edit courses, blog and website text, not leads or payments." />
      <Flash ok={sp.ok} error={sp.error} />
      <form action={addManager} className="card mb-6 flex flex-wrap items-end gap-3">
        <label className="block min-w-64 flex-1"><span className="label">Add a team member (email they registered with)</span><input className="input" name="email" type="email" required placeholder="name@example.com" /></label>
        <label className="block"><span className="label">As</span><select className="input" name="role" defaultValue="counsellor"><option value="counsellor">Sales / counsellor (leads)</option><option value="trainer">Trainer (their batches)</option><option value="manager">Content manager</option></select></label>
        <button className="btn">Add</button>
        <p className="muted w-full">They need an account first: send them <b>/register</b> (or they can sign in with Google once), then add their email here.</p>
      </form>
      <div className="card mb-8 overflow-x-auto p-0"><table className="table">
        <thead><tr><th>Name</th><th>Role</th><th>Since</th><th></th></tr></thead>
        <tbody>{(staff ?? []).map((s) => (
          <tr key={s.id}><td><p className="font-semibold">{s.full_name || "-"}</p><p className="muted">{s.email}</p></td>
            <td><Status s={ROLE_TONE[s.role] ?? "new"} label={s.role === "counsellor" ? "sales" : s.role} />
              {s.role === "counsellor" ? <form action={setMemberFlags} className="mt-2 flex flex-wrap items-center gap-3 text-xs"><input type="hidden" name="id" value={s.id} />
                <label className="flex items-center gap-1"><input type="checkbox" name="team_lead" defaultChecked={s.is_team_lead} /> Team lead</label>
                <label className="flex items-center gap-1"><input type="checkbox" name="on_leave" defaultChecked={s.on_leave} /> On leave</label>
                <button className="font-semibold text-brand-600 underline">Save</button></form> : null}</td><td>{day(s.created_at)}</td>
            <td>{s.role !== "admin" ? <form action={removeManager}><input type="hidden" name="id" value={s.id} /><Confirm message={`Remove ${s.email} from the team? They become a normal student account.`} className="text-sm text-red-600 underline">Remove</Confirm></form> : null}</td></tr>
        ))}</tbody></table></div>

      <form id="assign" action={saveAssignment} className="card scroll-mt-6 space-y-4">
        <div><h2 className="font-bold text-navy">Auto-assign new leads</h2><p className="muted text-sm">Applies to new enquiries, brochure downloads, checkout visits and CSV imports. Existing leads aren&apos;t changed.</p></div>
        <div className="grid gap-2 sm:grid-cols-3">{([["off", "Off", "Leads arrive unassigned; anyone can pick them up."], ["balanced", "Share evenly", "Each new lead goes to whoever has the fewest open leads."], ["by_course", "By course", "Pick a person per course; others are shared evenly."]] as const).map(([k, t, d]) => (
          <label key={k} className="flex cursor-pointer gap-2 rounded-xl p-3 ring-1 ring-line has-[:checked]:bg-mist has-[:checked]:ring-navy"><input type="radio" name="mode" value={k} defaultChecked={assign.mode === k} className="mt-1" /><span><b className="text-navy">{t}</b><span className="block text-xs text-slate-500">{d}</span></span></label>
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
