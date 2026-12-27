import type { Metadata } from "next";
import { againUrl, signedInRecently } from "@/lib/sensitive";
import Link from "next/link";
import { requireHr } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { acceptResignation, cancelResignation, closeExit, removeAccess, saveExit } from "@/app/actions/exits";
import { addDays, balances, EXIT_RATINGS, niceDay, STAFF_ROLES } from "@/lib/hr";
import { monthlyGross, rs } from "@/lib/payroll";
import { Flash, PageTitle, Stat, Status } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";

export const metadata: Metadata = { title: "Exits" };
const STATUS: Record<string, [string, string]> = { submitted: ["To answer", "interested"], accepted: ["Serving notice", "created"], done: ["Left", "closed"], withdrawn: ["Withdrawn", "active"] };

// Offboarding: resignations to accept, the notice-period checklist (handover, assets, final settlement, access) and past exits.
export default async function Exits({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { user } = await requireHr();
  const sp = await searchParams, today = todayIST(), sb = await createClient(), db = createAdminClient();
  const [{ data: open }, { data: past }, { data: team }] = await Promise.all([
    sb.from("resignations").select("*").in("status", ["submitted", "accepted"]).order("created_at"),
    sb.from("resignations").select("*").in("status", ["done", "withdrawn"]).order("created_at", { ascending: false }).limit(30),
    sb.from("profiles").select("id, full_name, email").in("role", [...STAFF_ROLES]).eq("is_demo", false).order("full_name"),
  ]);
  const fresh = await signedInRecently();
  const ids = [...new Set([...(open ?? []), ...(past ?? [])].map((r) => r.user_id))], leaving = (open ?? []).filter((r) => r.status === "accepted").map((r) => r.user_id);
  const [{ data: people }, { data: salaries }, { data: reports }, { data: leads }, bal, { data: kit }] = await Promise.all([
    ids.length ? db.from("profiles").select("id, full_name, email, role, employee_code, designation, joined_on").in("id", ids) : Promise.resolve({ data: [] }),
    leaving.length ? sb.from("salary_structures").select("*").in("user_id", leaving).lte("effective_from", today).order("effective_from", { ascending: false }) : Promise.resolve({ data: [] }),
    leaving.length ? db.from("profiles").select("reports_to").in("reports_to", leaving).in("role", [...STAFF_ROLES]) : Promise.resolve({ data: [] }),
    leaving.length ? db.from("enquiries").select("owner_id").in("owner_id", leaving).not("status", "in", "(enrolled,lost)") : Promise.resolve({ data: [] }),
    Promise.all(leaving.map((id) => balances(id))),
    leaving.length ? sb.from("assets").select("holder_id, name, serial").in("holder_id", leaving) : Promise.resolve({ data: [] }),
  ]);
  const who = (id: string | null) => { const p = people?.find((x) => x.id === id) ?? team?.find((x) => x.id === id); return p ? p.full_name || p.email || "-" : "-"; };
  const soon = (open ?? []).filter((r) => r.last_day && r.last_day <= addDays(today, 30)).length;
  return (
    <>
      <PageTitle title="Exits" sub="People resign from My HR. Accept with the last working day, then work through handover, company things, the final settlement and access before closing it." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="mb-6 grid grid-cols-3 gap-3">
        <Stat label="To answer" value={(open ?? []).filter((r) => r.status === "submitted").length} />
        <Stat label="Serving notice" value={leaving.length} />
        <Stat label="Last day within 30 days" value={soon} />
      </div>
      <div className="space-y-4">{(open ?? []).map((r) => {
        const p = people?.find((x) => x.id === r.user_id), name = who(r.user_id), staff = p && p.role !== "student", mine = r.user_id === user.id;
        const s = salaries?.find((x) => x.user_id === r.user_id), earned = bal[leaving.indexOf(r.user_id)]?.find((b) => b.kind === "earned")?.left;
        const under = (reports ?? []).filter((x) => x.reports_to === r.user_id).length, myLeads = (leads ?? []).filter((x) => x.owner_id === r.user_id).length;
        const left = r.last_day ? Math.round((Date.parse(r.last_day) - Date.parse(today)) / 864e5) : null;
        return (
          <section key={r.id} id={`exit-${r.id}`} className="card scroll-mt-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><h2 className="font-bold text-navy">{staff ? <Link href={`/hr/employees/${r.user_id}`} className="underline">{name}</Link> : name} <Status s={STATUS[r.status][1]} label={STATUS[r.status][0]} /></h2>
                <p className="muted text-sm">{[p?.employee_code, p?.designation, p?.joined_on && `joined ${niceDay(p.joined_on)}`].filter(Boolean).join(" · ")} · resigned {niceDay(r.created_at.slice(0, 10))}</p></div>
              {r.status === "accepted" ? <p className="text-sm">Last day <b>{niceDay(r.last_day!)}</b>{left! > 0 ? ` · ${left} days to go` : left === 0 ? " · today" : " · passed"}</p> : <p className="text-sm">Asked for <b>{niceDay(r.last_day_asked)}</b></p>}
            </div>
            <p className="mt-2 whitespace-pre-line text-sm text-slate-700">“{r.reason}”</p>
            {mine ? <p className="muted mt-2 text-sm">This is your own resignation: someone else in HR or an admin handles it.</p>
            : r.status === "submitted" ? <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-line pt-3">
              <form action={acceptResignation} className="flex flex-wrap items-end gap-2"><input type="hidden" name="id" value={r.id} />
                <label className="block"><span className="label">Last working day</span><input className="input" type="date" name="last_day" required defaultValue={r.last_day_asked} min={r.created_at.slice(0, 10)} /></label>
                <label className="block"><span className="label">Note to them (optional)</span><input className="input" name="note" maxLength={300} /></label>
                <button className="btn">Accept</button></form>
              <form action={cancelResignation}><input type="hidden" name="id" value={r.id} /><Confirm message={`Mark this resignation as withdrawn? ${name} stays on.`} className="btn-ghost">They&apos;re staying</Confirm></form>
            </div>
            : <div className="mt-3 grid gap-4 border-t border-line pt-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <form action={saveExit} className="grid gap-3 sm:grid-cols-2"><input type="hidden" name="id" value={r.id} />
                <label className="block"><span className="label">Last working day</span><input className="input" type="date" name="last_day" defaultValue={r.last_day ?? ""} /></label>
                <label className="block"><span className="label">Hands over to</span><select className="input" name="handover_to" defaultValue={r.handover_to ?? ""}><option value="">Nobody yet</option>{(team ?? []).filter((t) => t.id !== r.user_id).map((t) => <option key={t.id} value={t.id}>{t.full_name || t.email}</option>)}</select></label>
                <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="handover_done" defaultChecked={r.handover_done} /> Handover done</label>
                <label className="block sm:col-span-2"><span className="label">Company things to return</span><input className="input" name="assets" maxLength={500} defaultValue={r.assets ?? ""} placeholder="e.g. Laptop (Dell, AK-014), SIM, ID card" /></label>
                {(kit ?? []).some((k) => k.holder_id === r.user_id) ? <p className="text-sm text-slate-600 sm:col-span-2">On the assets list: {(kit ?? []).filter((k) => k.holder_id === r.user_id).map((k) => `${k.name}${k.serial ? ` (${k.serial})` : ""}`).join(", ")}. Mark each Returned on <Link className="underline" href={`/hr/employees/${r.user_id}#joining`}>their page</Link>.</p> : null}
                <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="assets_returned" defaultChecked={r.assets_returned} /> All returned</label>
                <label className="block"><span className="label">Final settlement (₹)</span><input className="input" type="number" min={0} step="0.01" name="settlement_amount" defaultValue={r.settlement_amount != null ? r.settlement_amount / 100 : ""} /></label>
                <label className="block"><span className="label">Settled on</span><input className="input" type="date" name="settled_on" defaultValue={r.settled_on ?? ""} /></label>
                <label className="block sm:col-span-2"><span className="label">Settlement note</span><input className="input" name="settlement_note" maxLength={300} defaultValue={r.settlement_note ?? ""} placeholder="e.g. 12 days' pay + 8 days' leave encashment − notice shortfall" /></label>
                <p className="muted text-xs sm:col-span-2">{!s ? "No salary on record. " : fresh ? `Monthly gross ${rs(monthlyGross(s))} (${rs(Math.round(monthlyGross(s) / 30))} a day over 30 days). ` : <><a className="text-brand-600 underline" href={againUrl("/hr/exits")}>Sign in again</a> to see their salary. </>}{earned != null ? `Earned leave left: ${earned} days.` : ""} Their last month&apos;s pay goes in the settlement, not the payroll, once access is removed.</p>
                <div className="sm:col-span-2"><button className="btn">Save checklist</button></div>
              </form>
              <div className="space-y-3 text-sm">
                {under ? <p className="rounded-lg bg-amber-50 p-2 text-amber-800">{under} {under === 1 ? "person reports" : "people report"} to them. An admin changes who they report to on the Team page.</p> : null}
                {myLeads ? <p className="rounded-lg bg-amber-50 p-2 text-amber-800">{myLeads} open lead{myLeads === 1 ? "" : "s"}. Reassign them from Leads.</p> : null}
                <div><p className="label">Handover notes from them</p><p className="whitespace-pre-line text-slate-700">{r.handover_notes || <span className="muted">Not written yet.</span>}</p></div>
                <div><p className="label">Exit interview</p>{r.exit_at ? <><p className="font-medium">{EXIT_RATINGS[r.exit_rating ?? 0]}</p><p className="whitespace-pre-line text-slate-700">{r.exit_feedback}</p></> : <p className="muted">Not given yet (they fill it in on My HR).</p>}</div>
                <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                  <Link href={`/experience-letter/${r.id}`} className="btn-ghost !h-9 text-sm">Experience letter</Link>
                  {r.access_removed ? <span className="pill bg-slate-100 text-slate-600">Access removed</span>
                    : <form action={removeAccess}><input type="hidden" name="id" value={r.id} /><Confirm message={`Remove ${name}'s access to the team pages now? Their account becomes a student account.`} className="btn-ghost !h-9 text-sm text-red-700">Remove access</Confirm></form>}
                  <form action={closeExit}><input type="hidden" name="id" value={r.id} /><Confirm message="Close this exit? Everything on the checklist should be done." className="btn !h-9 text-sm">Close exit</Confirm></form>
                </div>
                <form action={cancelResignation}><input type="hidden" name="id" value={r.id} /><Confirm message={`Mark this resignation as withdrawn? ${name} stays on.`} className="text-xs text-slate-500 underline">They&apos;re staying after all</Confirm></form>
              </div>
            </div>}
          </section>);
      })}
      {!open?.length ? <p className="card muted text-sm">No resignations open.</p> : null}</div>

      <section id="past" className="card mt-6 scroll-mt-6 overflow-x-auto">
        <h2 className="font-bold text-navy">Past exits</h2>
        {past?.length ? <table className="table mt-2"><thead><tr><th>Name</th><th>Status</th><th>Last day</th><th>Settlement</th><th>Exit rating</th><th></th></tr></thead><tbody>{past.map((r) => (
          <tr key={r.id}><td className="font-semibold">{who(r.user_id)}</td><td><Status s={STATUS[r.status][1]} label={STATUS[r.status][0]} /></td><td>{r.last_day ? niceDay(r.last_day) : "-"}</td>
            <td>{r.settlement_amount != null ? rs(r.settlement_amount) : "-"}{r.settled_on ? <p className="text-xs text-slate-500">{niceDay(r.settled_on)}</p> : null}</td><td>{r.exit_rating ? `${r.exit_rating}/5` : "-"}</td>
            <td>{r.status === "done" ? <Link href={`/experience-letter/${r.id}`} className="text-sm text-brand-600 underline">Experience letter</Link> : null}</td></tr>))}</tbody></table>
          : <p className="muted mt-2 text-sm">None yet.</p>}
      </section>
    </>
  );
}
