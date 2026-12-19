import { createAdminClient } from "@/lib/supabase/admin";
import { getRules, isMonth, monthOf, monthRange, monthStats, SOURCES } from "@/lib/sales-team";
import { decideFee, decideLink, markPayout, saveRules, saveTargets } from "@/app/actions/sales";
import { Flash, PageTitle, paise } from "@/components/app/ui";

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "-");
const mins = (m: number | null) => (m == null ? "-" : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`);
const SRC: Record<string, string> = { website: "Enquiry form", syllabus: "Brochure", offer: "Popup offer", checkout: "Checkout", register: "Enrol form", import: "Imported", waitlist: "Waitlist", ...SOURCES };

// Team results for a month. Team leads (/sales/team) see it read-only plus approvals; admins also set targets, rules and payouts.
// Callers check access first: this reads with the service client.
export default async function SalesReport({ admin, sp }: { admin: boolean; sp: { month?: string; ok?: string; error?: string } }) {
  const month = isMonth(sp.month) ? sp.month : monthOf();
  const { from, to, label } = monthRange(month);
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i + 1); return monthOf(d); });
  const db = createAdminClient();
  const [rows, rules, { data: pending }, { data: leads }, { data: courses }] = await Promise.all([
    monthStats(month), getRules(),
    db.from("registration_links").select("code, enquiry_id, name, fee, course_ids, created_by, created_at").eq("approval", "needed").eq("cancelled", false).order("created_at"),
    db.from("enquiries").select("source, course_id, status").gte("created_at", from).lt("created_at", to).limit(5000),
    db.from("courses").select("id, title, fee").order("sort_order"),
  ]);
  const { data: fees } = await db.from("payments").select("id, amount, gst_amount, list_amount, course_id, course_ids, paid_at, credited_to, profiles!payments_student_id_fkey(full_name, phone)").eq("fee_review", "needed").eq("status", "paid").order("paid_at");
  const title = (id: string | null) => courses?.find((c) => c.id === id)?.title ?? "No course";
  const funnel = (key: "source" | "course_id") => Object.entries((leads ?? []).reduce<Record<string, { n: number; won: number }>>((a, l) => {
    const k = String(l[key] ?? ""); a[k] ??= { n: 0, won: 0 }; a[k].n++; if (l.status === "enrolled") a[k].won++; return a;
  }, {})).sort((a, b) => b[1].n - a[1].n);
  const nameOf = (id: string | null) => rows.find((r) => r.id === id)?.name ?? "Admin";
  const tot = rows.reduce((a, r) => ({ collected: a.collected + r.collected, enrols: a.enrols + r.enrols, incentive: a.incentive + r.incentive }), { collected: 0, enrols: 0, incentive: 0 });
  return (
    <>
      <PageTitle title={admin ? "Sales team" : "Team"} sub={`${label} · collected ${paise(tot.collected)} (before GST) · ${tot.enrols} enrolments · incentives ${paise(tot.incentive)}`}>
        <form method="get" className="flex gap-2"><select className="input" name="month" defaultValue={month} aria-label="Month">{months.map((m) => <option key={m} value={m}>{monthRange(m).label}</option>)}</select><button className="btn-ghost">Show</button></form>
        {admin ? <a className="btn-ghost" href={`/admin/sales/export?month=${month}`}>Export CSV</a> : null}
      </PageTitle>
      <Flash ok={sp.ok} error={sp.error} />

      <section id="report" className="card mb-6 overflow-x-auto p-0"><table className="table">
        <thead><tr><th>Salesperson</th><th>Leads</th><th>Contacted</th><th>First contact</th><th>Calls</th><th>Won</th><th>Collected</th><th>Enrolments</th><th>Incentive</th>{admin ? <th>Payout</th> : null}</tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id}>
            <td><p className="font-semibold">{r.name}</p><p className="text-xs text-slate-500">{[r.lead ? "Team lead" : "", r.onLeave ? "On leave" : ""].filter(Boolean).join(" · ")}</p></td>
            <td>{r.leads}</td><td>{pct(r.contacted, r.leads)}</td><td>{mins(r.firstContactMins)}</td><td>{r.calls}</td><td>{r.won} <span className="text-xs text-slate-500">({pct(r.won, r.leads)})</span></td>
            <td>{paise(r.collected)}{r.targetRevenue ? <p className={`text-xs ${r.collected >= r.targetRevenue ? "text-emerald-700" : "text-slate-500"}`}>{pct(r.collected, r.targetRevenue)} of {paise(r.targetRevenue)}</p> : null}</td>
            <td>{r.enrols}{r.targetEnrols ? <span className="text-xs text-slate-500"> / {r.targetEnrols}</span> : null}</td>
            <td className="font-semibold">{paise(r.incentive)}</td>
            {admin ? <td>{r.paidOut != null ? <form action={markPayout} className="flex items-center gap-2"><input type="hidden" name="user_id" value={r.id} /><input type="hidden" name="month" value={month} /><input type="hidden" name="undo" value="1" /><span className="text-emerald-700">Paid {paise(r.paidOut)}</span><button className="text-xs text-slate-500 underline">undo</button></form>
              : r.incentive ? <form action={markPayout}><input type="hidden" name="user_id" value={r.id} /><input type="hidden" name="month" value={month} /><input type="hidden" name="amount" value={r.incentive} /><button className="text-sm font-semibold text-brand-600 underline">Mark paid</button></form> : "-"}</td> : null}
          </tr>))}</tbody></table>
        {!rows.length ? <p className="muted p-6 text-center">No salespeople yet. Add one on the Team page with the Counsellor (sales) role.</p> : null}</section>

      <section id="approvals" className="card mb-6 scroll-mt-6"><h2 className="mb-3 font-bold text-navy">Discounts waiting for approval</h2>
        {pending?.length ? <ul className="divide-y divide-line text-sm">{pending.map((l) => {
          const list = l.course_ids.reduce((a, id) => a + (courses?.find((c) => c.id === id)?.fee ?? 0) * 100, 0);
          return <li key={l.code} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div><a className="font-semibold text-navy underline" href={`${admin ? "/admin" : "/sales"}/enquiries/${l.enquiry_id}#reg-links`}>{l.name || "Lead"}</a>
              <p className="text-slate-500">{l.course_ids.map(title).join(", ")} · <b>{paise(l.fee)}</b> instead of {paise(list)} ({pct(list - l.fee, list)} off) · by {nameOf(l.created_by)}</p></div>
            <div className="flex gap-3">{(["approve", "reject"] as const).map((d) => <form key={d} action={decideLink}><input type="hidden" name="code" value={l.code} /><input type="hidden" name="enquiry_id" value={l.enquiry_id ?? ""} /><input type="hidden" name="back" value="team" />
              <button name="decision" value={d} className={d === "approve" ? "font-semibold text-emerald-700 underline" : "text-red-600 underline"}>{d === "approve" ? "Approve" : "Reject"}</button></form>)}</div></li>;
        })}</ul> : <p className="muted text-sm">Nothing waiting. Links more than {rules.discount_pct}% below the listed fee land here.</p>}</section>

      <section id="fees" className="card mb-6 scroll-mt-6"><h2 className="mb-1 font-bold text-navy">Fees below the listed price: approve to open the course</h2>
        <p className="muted mb-3 text-sm">The student entered the fee agreed in counselling on the enrol page and paid it. Approve to enrol them; reject if it wasn&apos;t agreed (then refund in Razorpay).</p>
        {fees?.length ? <ul className="divide-y divide-line text-sm">{fees.map((p) => {
          const ids = p.course_ids?.length ? p.course_ids : [p.course_id];
          const listed = ids.reduce((a, id) => a + (courses?.find((c) => c.id === id)?.fee ?? 0) * 100, 0);
          return <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div><p className="font-semibold">{p.profiles?.full_name} · {p.profiles?.phone}</p>
              <p className="text-slate-500">{ids.map(title).join(", ")} · paid <b>{paise(p.amount - p.gst_amount)}</b> + GST, listed {paise(listed)} ({pct(listed - (p.amount - p.gst_amount), listed)} lower){p.credited_to ? ` · ${nameOf(p.credited_to)}'s lead` : ""}</p></div>
            <div className="flex gap-3">{(["approve", "reject"] as const).map((d) => <form key={d} action={decideFee}><input type="hidden" name="id" value={p.id} />
              <button name="decision" value={d} className={d === "approve" ? "btn !py-2" : "text-sm text-red-600 underline"}>{d === "approve" ? "Approve & enrol" : "Reject"}</button></form>)}</div></li>;
        })}</ul> : <p className="muted text-sm">Nothing waiting.</p>}</section>

      <div className="mb-6 grid gap-6 xl:grid-cols-2">{([["Leads by source", funnel("source"), (k: string) => SRC[k] ?? k], ["Leads by course", funnel("course_id"), (k: string) => title(k || null)]] as const).map(([h, f, lab]) => (
        <section key={h} className="card overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">{h} · {label}</h2>
          <table className="table"><thead><tr><th>{h.split(" ").pop()}</th><th>Leads</th><th>Enrolled</th><th>Conversion</th></tr></thead>
            <tbody>{f.map(([k, v]) => <tr key={k}><td>{lab(k)}</td><td>{v.n}</td><td>{v.won}</td><td>{pct(v.won, v.n)}</td></tr>)}</tbody></table>
          {!f.length ? <p className="muted p-5">No leads this month.</p> : null}</section>))}</div>

      {admin ? <>
        <form id="targets" action={saveTargets} className="card mb-6 scroll-mt-6 space-y-3">
          <input type="hidden" name="month" value={month} />
          <h2 className="font-bold text-navy">Targets for {label}</h2>
          <p className="muted text-sm">Collections are counted before GST. Leave 0 for no target.</p>
          <div className="grid gap-2">{rows.map((r) => (
            <div key={r.id} className="grid items-center gap-3 sm:grid-cols-[1fr_12rem_10rem]"><input type="hidden" name="member" value={r.id} /><span className="font-semibold">{r.name}</span>
              <label className="flex items-center gap-2 text-sm">₹<input className="input" name={`rev:${r.id}`} type="number" min={0} step="1000" defaultValue={r.targetRevenue / 100 || ""} placeholder="Collection" aria-label={`${r.name} collection target`} /></label>
              <label className="flex items-center gap-2 text-sm"><input className="input" name={`enr:${r.id}`} type="number" min={0} defaultValue={r.targetEnrols || ""} placeholder="Enrolments" aria-label={`${r.name} enrolment target`} /></label></div>))}</div>
          {rows.length ? <button className="btn">Save targets</button> : null}
        </form>
        <form id="rules" action={saveRules} className="card scroll-mt-6 space-y-3">
          <h2 className="font-bold text-navy">Incentive and team rules</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block"><span className="label">% of collections up to target</span><input className="input" name="base_pct" type="number" min={0} max={100} step="0.1" defaultValue={rules.base_pct} /></label>
            <label className="block"><span className="label">% of collections above target</span><input className="input" name="bonus_pct" type="number" min={0} max={100} step="0.1" defaultValue={rules.bonus_pct} /></label>
            <label className="block"><span className="label">₹ per enrolment (0 = off)</span><input className="input" name="per_enrol" type="number" min={0} step="50" defaultValue={rules.per_enrol} /></label>
            <label className="block"><span className="label">…after this many enrolments</span><input className="input" name="per_enrol_after" type="number" min={0} defaultValue={rules.per_enrol_after} /></label>
            <label className="block"><span className="label">Reassign new leads not contacted in (hours, 0 = off)</span><input className="input" name="sla_hours" type="number" min={0} max={720} defaultValue={rules.sla_hours} /></label>
            <label className="block"><span className="label">Discount needing approval (% below listed fee, 0 = never)</span><input className="input" name="discount_pct" type="number" min={0} max={100} defaultValue={rules.discount_pct} /></label>
          </div>
          <button className="btn">Save rules</button>
        </form>
      </> : null}
    </>
  );
}
