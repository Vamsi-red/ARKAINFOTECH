import { meFor, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { applyLeave, cancelLeave, checkIn, checkOut } from "@/app/actions/hr";
import { balances, fmtHours, hoursBetween, hrSettings, isLate, istTime, LEAVE_KINDS, LEAVE_STATUS, niceDay, weekday, type LeaveKind } from "@/lib/hr";
import { Flash, PageTitle, Status } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import LeaveRequest from "./LeaveRequest";
import Claims from "./Claims";

// Every team member's own HR page: check in/out, leave balances, apply for leave, their requests,
// leave waiting for their approval (people who report to them), this month's attendance and coming holidays.
export default async function MyHr({ sp }: { sp: { ok?: string; error?: string; claim?: string } }) {
  const { user, profile } = await requireStaff();
  const sb = await createClient();
  const today = todayIST(), here = meFor(profile.role);
  const [s, bal, { data: rows }, { data: mine }, { data: asks }, { data: hols }, { data: boss }] = await Promise.all([
    hrSettings(), balances(user.id),
    sb.from("staff_attendance").select("*").eq("user_id", user.id).gte("day", `${today.slice(0, 7)}-01`).order("day", { ascending: false }),
    sb.from("leave_requests").select("*").eq("user_id", user.id).order("from_day", { ascending: false }).limit(20),
    sb.from("leave_requests").select("*").eq("manager_id", user.id).eq("status", "manager").order("from_day"),
    sb.from("holidays").select("*").gte("day", today).order("day").limit(6),
    profile.reports_to ? sb.from("profiles").select("full_name, email").eq("id", profile.reports_to).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const { data: people } = asks?.length ? await sb.from("profiles").select("id, full_name, email").in("id", asks.map((a) => a.user_id)) : { data: [] };
  const t = (rows ?? []).find((r) => r.day === today);
  const holidayToday = (hols ?? []).find((h) => h.day === today);
  const offToday = s.weekOff.includes(weekday(today));
  const approver = boss ? boss.full_name || boss.email : null;

  return (
    <>
      <PageTitle title="My HR" sub={`Check in when you start and check out when you leave. Leave goes to ${approver ? `${approver} (your manager), then HR` : "HR"} for approval.`} />
      {sp.claim ? null : <Flash ok={sp.ok} error={sp.error} />}

      <div className="mb-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <section className="card">
          <h2 className="font-bold text-navy">Today · {niceDay(today)}</h2>
          {holidayToday || offToday ? <p className="muted mt-1 text-sm">{holidayToday ? `Holiday: ${holidayToday.name}.` : "Weekly off."} You can still check in if you&apos;re working.</p> : null}
          {!t?.check_in ? <form action={checkIn} className="mt-4 flex flex-wrap items-center gap-4">
            <button className="btn">Check in</button>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="wfh" /> Working from home</label>
          </form>
            : !t.check_out ? <div className="mt-4 flex flex-wrap items-center gap-4">
              <p className="text-sm">Checked in at <b>{istTime(t.check_in)}</b>{t.wfh ? " · from home" : ""}{isLate(t.check_in, s) ? <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">Late</span> : null}</p>
              <form action={checkOut}><button className="btn">Check out</button></form></div>
              : <p className="mt-4 text-sm">Done for today: in at <b>{istTime(t.check_in)}</b>, out at <b>{istTime(t.check_out)}</b> · {fmtHours(hoursBetween(t.check_in, t.check_out))}{t.wfh ? " · from home" : ""}</p>}
          <p className="muted mt-3 text-xs">Office starts at {s.start}; check-ins after {s.grace} minutes count as late. Forgot to check in or out? Ask HR to correct it.</p>
        </section>
        <section className="card">
          <h2 className="font-bold text-navy">Leave left this year</h2>
          <dl className="mt-3 grid grid-cols-3 gap-3 text-center">{bal.map((b) => (
            <div key={b.kind} className="rounded-xl bg-mist p-3"><dt className="text-xs text-slate-500">{LEAVE_KINDS[b.kind]}</dt><dd className="text-2xl font-bold text-navy">{b.left}</dd>
              <dd className="text-xs text-slate-500">of {b.allowed}{b.pending ? ` · ${b.pending} waiting` : ""}</dd></div>))}</dl>
        </section>
      </div>

      {asks?.length ? <section id="approvals" className="card mb-6 scroll-mt-6">
        <h2 className="font-bold text-navy">Waiting for your approval ({asks.length})</h2>
        <p className="muted text-sm">People who report to you. After you approve, HR gives the final approval.</p>
        <div className="mt-2 divide-y divide-line">{asks.map((r) => {
          const p = people?.find((x) => x.id === r.user_id);
          return <LeaveRequest key={r.id} r={r} name={p?.full_name || p?.email || "-"} back={`${here}#approvals`} />;
        })}</div>
      </section> : null}

      <div className="mb-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <form id="leave" action={applyLeave} className="card scroll-mt-6 space-y-3">
          <h2 className="font-bold text-navy">Apply for leave</h2>
          <label className="block"><span className="label">Type</span><select className="input" name="kind" defaultValue="casual">{Object.entries(LEAVE_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="label">From</span><input className="input" type="date" name="from" required defaultValue={today} /></label>
            <label className="block"><span className="label">To</span><input className="input" type="date" name="to" required defaultValue={today} /></label>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="half_day" /> Half day (same first and last day)</label>
          <label className="block"><span className="label">Reason</span><textarea className="input min-h-20" name="reason" required maxLength={500} /></label>
          <p className="muted text-xs">Weekly offs and holidays inside the dates aren&apos;t counted.</p>
          <button className="btn">Send request</button>
        </form>
        <section className="card overflow-x-auto">
          <h2 className="font-bold text-navy">My requests</h2>
          {mine?.length ? <table className="table mt-2"><thead><tr><th>Leave</th><th>Days</th><th>Status</th><th></th></tr></thead><tbody>{mine.map((r) => (
            <tr key={r.id}><td><p className="font-semibold">{LEAVE_KINDS[r.kind as LeaveKind]}</p><p className="muted text-xs">{r.from_day === r.to_day ? niceDay(r.from_day) : `${niceDay(r.from_day)} – ${niceDay(r.to_day)}`}</p>{r.note ? <p className="text-xs text-slate-600">“{r.note}”</p> : null}</td>
              <td>{Number(r.days)}</td><td><Status s={LEAVE_STATUS[r.status][1]} label={LEAVE_STATUS[r.status][0]} /></td>
              <td>{r.status === "manager" || r.status === "hr" || (r.status === "approved" && r.from_day > today) ? <form action={cancelLeave}><input type="hidden" name="id" value={r.id} /><Confirm message="Cancel this leave request?" className="text-sm text-red-600 underline">Cancel</Confirm></form> : null}</td></tr>
          ))}</tbody></table> : <p className="muted mt-2 text-sm">No leave requests yet.</p>}
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section className="card overflow-x-auto">
          <h2 className="font-bold text-navy">This month</h2>
          {rows?.length ? <table className="table mt-2"><thead><tr><th>Day</th><th>In</th><th>Out</th><th>Hours</th></tr></thead><tbody>{rows.map((r) => (
            <tr key={r.day}><td>{niceDay(r.day)}{r.wfh ? <span className="ml-2 text-xs text-slate-500">from home</span> : null}</td>
              <td>{istTime(r.check_in)}{r.check_in && isLate(r.check_in, s) ? <span className="ml-1 text-xs text-amber-700">late</span> : null}</td><td>{istTime(r.check_out)}</td><td>{fmtHours(hoursBetween(r.check_in, r.check_out))}</td></tr>
          ))}</tbody></table> : <p className="muted mt-2 text-sm">No check-ins this month yet.</p>}
        </section>
        <section className="card">
          <h2 className="font-bold text-navy">Coming holidays</h2>
          {hols?.length ? <ul className="mt-2 space-y-1.5 text-sm">{hols.map((h) => <li key={h.day} className="flex justify-between gap-3"><span>{h.name}</span><span className="text-slate-500">{niceDay(h.day)}</span></li>)}</ul>
            : <p className="muted mt-2 text-sm">HR hasn&apos;t added any yet.</p>}
        </section>
      </div>
      <Claims me={user.id} flash={sp.claim ? <Flash ok={sp.ok} error={sp.error} /> : null} />
    </>
  );
}
