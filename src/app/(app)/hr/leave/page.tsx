import type { Metadata } from "next";
import { requireHr } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { saveHrSettings } from "@/app/actions/hr";
import { addDays, hrSettings, LEAVE_KINDS, LEAVE_STATUS, niceDay, WEEKDAYS, type LeaveKind } from "@/lib/hr";
import { Flash, PageTitle, Status, when } from "@/components/app/ui";
import LeaveRequest from "@/app/(app)/_content/hr/LeaveRequest";

export const metadata: Metadata = { title: "Leave" };

export default async function Leave({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { user } = await requireHr();
  const sp = await searchParams, today = todayIST();
  const sb = await createClient();
  const [s, { data: open }, { data: away }, { data: done }, { data: people }] = await Promise.all([
    hrSettings(),
    sb.from("leave_requests").select("*").in("status", ["hr", "manager"]).order("from_day"),
    sb.from("leave_requests").select("user_id, kind, from_day, to_day, half_day").eq("status", "approved").lte("from_day", addDays(today, 30)).gte("to_day", today).order("from_day"),
    sb.from("leave_requests").select("*").in("status", ["approved", "rejected", "cancelled"]).order("decided_at", { ascending: false, nullsFirst: false }).limit(20),
    sb.from("profiles").select("id, full_name, email").in("role", ["admin", "manager", "counsellor", "trainer", "hr"]),
  ]);
  const name = (id: string | null) => { const p = people?.find((x) => x.id === id); return p ? p.full_name || p.email || "-" : "-"; };
  const hr = (open ?? []).filter((r) => r.status === "hr"), mgr = (open ?? []).filter((r) => r.status === "manager");
  const span = (a: string, b: string) => (a === b ? niceDay(a) : `${niceDay(a)} – ${niceDay(b)}`);

  return (
    <>
      <PageTitle title="Leave" sub="Requests go to the person's reporting manager first, then to HR for the final approval. HR can also decide a request that's still with the manager. Nobody approves their own leave." />
      <Flash ok={sp.ok} error={sp.error} />
      <section className="card mb-6">
        <h2 className="font-bold text-navy">Waiting for HR ({hr.length})</h2>
        {hr.length ? <div className="divide-y divide-line">{hr.map((r) => r.user_id === user.id
          ? <p key={r.id} className="py-3 text-sm">Your own {LEAVE_KINDS[r.kind as LeaveKind].toLowerCase()} for {span(r.from_day, r.to_day)} needs another HR person or an admin.</p>
          : <LeaveRequest key={r.id} r={r} name={name(r.user_id)} back="/hr/leave" extra={r.manager_at ? `approved by ${name(r.manager_id)}` : "reports to Admin"} />)}</div>
          : <p className="muted mt-2 text-sm">Nothing to approve.</p>}
      </section>
      {mgr.length ? <section className="card mb-6">
        <h2 className="font-bold text-navy">With managers ({mgr.length})</h2>
        <p className="muted text-sm">Still waiting for the reporting manager. Approving here skips them.</p>
        <div className="divide-y divide-line">{mgr.map((r) => r.user_id === user.id ? null : <LeaveRequest key={r.id} r={r} name={name(r.user_id)} back="/hr/leave" extra={`with ${name(r.manager_id)}`} />)}</div>
      </section> : null}

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-bold text-navy">Away in the next 30 days</h2>
          {away?.length ? <ul className="mt-2 space-y-1.5 text-sm">{away.map((l, i) => (
            <li key={i} className="flex flex-wrap justify-between gap-2"><span><b>{name(l.user_id)}</b> · {LEAVE_KINDS[l.kind as LeaveKind]}{l.half_day ? " (half day)" : ""}</span><span className="text-slate-500">{span(l.from_day, l.to_day)}</span></li>))}</ul>
            : <p className="muted mt-2 text-sm">No approved leave coming up.</p>}
        </section>
        <form id="settings" action={saveHrSettings} className="card scroll-mt-6 space-y-3">
          <h2 className="font-bold text-navy">Allowances and office hours</h2>
          <div className="grid grid-cols-3 gap-3">{(["casual", "sick", "earned"] as const).map((k) => (
            <label key={k} className="block"><span className="label">{LEAVE_KINDS[k]} / year</span><input className="input" type="number" min={0} max={365} name={k} defaultValue={s[k]} /></label>))}</div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="label">Office starts</span><input className="input" type="time" name="start" defaultValue={s.start} required /></label>
            <label className="block"><span className="label">Late after (minutes)</span><input className="input" type="number" min={0} max={120} name="grace" defaultValue={s.grace} /></label>
          </div>
          <fieldset><legend className="label">Weekly off</legend><div className="flex flex-wrap gap-2">{WEEKDAYS.map((d, i) => (
            <label key={d} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm ring-1 ring-line"><input type="checkbox" name="weekOff" value={i} defaultChecked={s.weekOff.includes(i)} />{d}</label>))}</div></fieldset>
          <p className="muted text-xs">Unpaid leave and work from home have no limit. Weekly offs and holidays aren&apos;t counted as leave days.</p>
          <div className="grid grid-cols-2 items-end gap-3 border-t border-line pt-3">
            <label className="block"><span className="label">Probation (months)</span><input className="input" type="number" min={0} max={24} name="probation" defaultValue={s.probation} /></label>
            <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="reportReminder" defaultChecked={s.reportReminder} />Remind people who miss a daily report</label>
          </div>
          <p className="muted text-xs">HR gets an alert a week before someone&apos;s probation ends and on the day (0 turns it off).</p>
          <button className="btn">Save settings</button>
        </form>
      </div>

      <section className="card overflow-x-auto">
        <h2 className="font-bold text-navy">Recently decided</h2>
        {done?.length ? <table className="table mt-2"><thead><tr><th>Name</th><th>Leave</th><th>Days</th><th>Status</th><th>By</th></tr></thead><tbody>{done.map((r) => (
          <tr key={r.id}><td className="font-semibold">{name(r.user_id)}</td><td>{LEAVE_KINDS[r.kind as LeaveKind]}<p className="muted text-xs">{span(r.from_day, r.to_day)}</p></td><td>{Number(r.days)}</td>
            <td><Status s={LEAVE_STATUS[r.status][1]} label={LEAVE_STATUS[r.status][0]} />{r.note ? <p className="mt-1 text-xs text-slate-500">“{r.note}”</p> : null}</td>
            <td className="text-sm">{r.status === "cancelled" ? "Cancelled by them" : name(r.decided_by)}<p className="muted text-xs">{when(r.decided_at)}</p></td></tr>))}</tbody></table>
          : <p className="muted mt-2 text-sm">Nothing yet.</p>}
      </section>
    </>
  );
}
