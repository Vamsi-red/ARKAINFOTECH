import { UseMyLocation } from "@/app/(app)/_content/hr/CheckIn";
import type { Metadata } from "next";
import { requireHr } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { saveHrSettings } from "@/app/actions/hr";
import Link from "next/link";
import { addDays, hrSettings, LEAVE_KINDS, LEAVE_STATUS, monthEnd, niceDay, STAFF_ROLES, weekday, WEEKDAYS, type LeaveKind } from "@/lib/hr";
import { Flash, PageTitle, Status, when } from "@/components/app/ui";
import LeaveRequest from "@/app/(app)/_content/hr/LeaveRequest";

export const metadata: Metadata = { title: "Leave" };

export default async function Leave({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; m?: string }> }) {
  const { user } = await requireHr();
  const sp = await searchParams, today = todayIST();
  const sb = await createClient();
  const m = /^\d{4}-\d{2}$/.test(sp.m ?? "") ? sp.m! : today.slice(0, 7), mFrom = `${m}-01`, mTo = monthEnd(m), year = today.slice(0, 4);
  const [s, { data: open }, { data: away }, { data: done }, { data: people }, { data: cal }, { data: hols }, { data: yearLeave }, { data: depts }] = await Promise.all([
    hrSettings(),
    sb.from("leave_requests").select("*").in("status", ["hr", "manager"]).order("from_day"),
    sb.from("leave_requests").select("user_id, kind, from_day, to_day, half_day").eq("status", "approved").lte("from_day", addDays(today, 30)).gte("to_day", today).order("from_day"),
    sb.from("leave_requests").select("*").in("status", ["approved", "rejected", "cancelled"]).order("decided_at", { ascending: false, nullsFirst: false }).limit(20),
    sb.from("profiles").select("id, full_name, email, department_id").in("role", [...STAFF_ROLES]),
    sb.from("leave_requests").select("user_id, kind, from_day, to_day, half_day, status").in("status", ["approved", "manager", "hr"]).neq("kind", "wfh").lte("from_day", mTo).gte("to_day", mFrom),
    sb.from("holidays").select("day, name").gte("day", mFrom).lte("day", mTo),
    sb.from("leave_requests").select("user_id, kind, days").eq("status", "approved").gte("from_day", `${year}-01-01`).lte("from_day", `${year}-12-31`),
    sb.from("departments").select("id, name").order("sort_order"),
  ]);
  // Leave calendar: the month in weeks from Monday, with who is away each day (waiting requests shown faded)
  const first = (weekday(mFrom) + 6) % 7, days = Array.from({ length: Number(mTo.slice(8)) }, (_, i) => addDays(mFrom, i));
  const cells: (string | null)[] = [...Array(first).fill(null), ...days];
  const shift = (n: number) => addDays(n < 0 ? mFrom : addDays(mTo, 1), n < 0 ? -1 : 0).slice(0, 7);
  // Leave days this year by department and type (approved leave, by the year it starts in)
  const deptOf = (uid: string) => depts?.find((d) => d.id === people?.find((p) => p.id === uid)?.department_id)?.name ?? "No department";
  const kinds = ["casual", "sick", "earned", "unpaid"] as const;
  const byDept = [...new Set([...(depts ?? []).map((d) => d.name), "No department"])].map((d) => {
    const rows = (yearLeave ?? []).filter((l) => deptOf(l.user_id) === d && l.kind !== "wfh");
    return { d, people: new Set(rows.map((r) => r.user_id)).size, ...Object.fromEntries(kinds.map((k) => [k, rows.filter((r) => r.kind === k).reduce((a, r) => a + Number(r.days), 0)])) as Record<(typeof kinds)[number], number> };
  }).filter((r) => kinds.some((k) => r[k]));
  const name = (id: string | null) => { const p = people?.find((x) => x.id === id); return p ? p.full_name || p.email || "-" : "-"; };
  const hr = (open ?? []).filter((r) => r.status === "hr"), mgr = (open ?? []).filter((r) => r.status === "manager");
  const span = (a: string, b: string) => (a === b ? niceDay(a) : `${niceDay(a)} – ${niceDay(b)}`);

  return (
    <>
      <PageTitle title="Leave" sub="Requests go to the person's reporting manager first, then to HR for the final approval. HR can also decide a request that's still with the manager. Nobody approves their own leave."><a className="btn-ghost" href="/hr/holidays">Holidays</a></PageTitle>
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

      <div className="mb-6 grid items-start gap-4 lg:grid-cols-2">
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
            <label className="block"><span className="label">Office ends</span><input className="input" type="time" name="end" defaultValue={s.end} required /></label>
          </div>
          <label className="block"><span className="label">Late after (minutes)</span><input className="input" type="number" min={0} max={120} name="grace" defaultValue={s.grace} /></label>
          <fieldset><legend className="label">Weekly off</legend><div className="flex flex-wrap gap-2">{WEEKDAYS.map((d, i) => (
            <label key={d} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm ring-1 ring-line"><input type="checkbox" name="weekOff" value={i} defaultChecked={s.weekOff.includes(i)} />{d}</label>))}</div></fieldset>
          <p className="muted text-xs">Unpaid leave and work from home have no limit. Weekly offs and holidays aren&apos;t counted as leave days.</p>
          <div className="grid grid-cols-2 items-end gap-3 border-t border-line pt-3">
            <label className="block"><span className="label">Probation (months)</span><input className="input" type="number" min={0} max={24} name="probation" defaultValue={s.probation} /></label>
            <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="reportReminder" defaultChecked={s.reportReminder} />Remind people who miss a daily report</label>
          </div>
          <p className="muted text-xs">HR gets an alert a week before someone&apos;s probation ends and on the day (0 turns it off).</p>
          <label className="block"><span className="label">Usual notice period (days)</span><input className="input" type="number" min={0} max={180} name="notice" defaultValue={s.notice} /></label>
          <fieldset className="space-y-2 border-t border-line pt-3"><legend className="label pt-3">Office location for check-in</legend>
            <div className="grid grid-cols-3 gap-3">
              <label className="block"><span className="label">Latitude</span><input className="input" name="office_lat" inputMode="decimal" defaultValue={s.office?.lat ?? ""} placeholder="17.4401" /></label>
              <label className="block"><span className="label">Longitude</span><input className="input" name="office_lng" inputMode="decimal" defaultValue={s.office?.lng ?? ""} placeholder="78.3489" /></label>
              <label className="block"><span className="label">Within (metres)</span><input className="input" type="number" min={50} max={5000} name="office_radius" defaultValue={s.office?.radius ?? 200} /></label>
            </div>
            <UseMyLocation />
            <p className="muted text-xs">When set, office check-ins only work from this close to the office (the phone or laptop shares its location once). Work from home check-ins work anywhere. Leave both empty to turn it off.</p>
          </fieldset>
          <button className="btn">Save settings</button>
        </form>
      </div>

      <section id="calendar" className="card mb-6 scroll-mt-6 overflow-x-auto">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className="font-bold text-navy">Leave calendar · {new Date(`${mFrom}T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}</h2>
          <Link className="text-sm text-brand-600 underline" href={`/hr/leave?m=${shift(-1)}#calendar`}>← Previous</Link>
          <Link className="text-sm text-brand-600 underline" href={`/hr/leave?m=${shift(1)}#calendar`}>Next →</Link>
          {m !== today.slice(0, 7) ? <Link className="text-sm text-brand-600 underline" href="/hr/leave#calendar">This month</Link> : null}
        </div>
        <div className="grid min-w-[640px] grid-cols-7 gap-1 text-xs">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="px-1 font-semibold text-slate-500">{d}</div>)}
          {cells.map((d, i) => {
            if (!d) return <div key={`x${i}`} />;
            const hol = hols?.find((h) => h.day === d), off = s.weekOff.includes(weekday(d)), out = hol || off ? [] : (cal ?? []).filter((l) => l.from_day <= d && l.to_day >= d);
            return <div key={d} className={`min-h-20 rounded-lg p-1.5 ring-1 ring-line ${d === today ? "ring-2 ring-brand" : ""} ${hol || off ? "bg-slate-50" : "bg-white"}`}>
              <p className="font-semibold text-slate-600">{Number(d.slice(8))}{hol ? <span className="ml-1 font-normal text-rose-700">{hol.name}</span> : off ? <span className="ml-1 font-normal text-slate-400">off</span> : null}</p>
              {out.map((l, j) => <p key={j} className={`truncate ${l.status === "approved" ? "text-violet-800" : "text-slate-400"}`} title={`${name(l.user_id)}: ${LEAVE_KINDS[l.kind as LeaveKind]}${l.half_day ? " (half day)" : ""}${l.status === "approved" ? "" : " (waiting for approval)"}`}>
                {name(l.user_id)}{l.half_day ? " ½" : ""}{l.status === "approved" ? "" : " ?"}</p>)}
            </div>;
          })}
        </div>
        <p className="muted mt-2 text-xs">Approved leave in purple; grey with ? is still waiting for approval. Work from home isn&apos;t shown.</p>
      </section>

      <section className="card mb-6 overflow-x-auto">
        <h2 className="font-bold text-navy">Leave by department · {year}</h2>
        {byDept.length ? <table className="table mt-2"><thead><tr><th>Department</th><th>People on leave</th>{kinds.map((k) => <th key={k}>{LEAVE_KINDS[k]}</th>)}<th>Total days</th></tr></thead>
          <tbody>{byDept.map((r) => <tr key={r.d}><td className="font-semibold">{r.d}</td><td>{r.people}</td>{kinds.map((k) => <td key={k}>{r[k] || "-"}</td>)}<td className="font-semibold">{kinds.reduce((a, k) => a + r[k], 0)}</td></tr>)}</tbody></table>
          : <p className="muted mt-2 text-sm">No approved leave this year yet.</p>}
        <p className="muted mt-2 text-xs">Approved leave in days, by the year it starts in. Attendance per department for a month is in Reports → Departments (admins).</p>
      </section>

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
