import { meFor, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { applyLeave, cancelLeave, checkOut, saveMyProfile, toggleBreak } from "@/app/actions/hr";
import { EMPLOYMENT_STATUS, EMPLOYMENT_TYPES } from "@/lib/org";
import StaffDocs from "./StaffDocs";
import { balances, fmtHours, hrSettings, isEarly, isLate, istTime, LEAVE_KINDS, LEAVE_STATUS, niceDay, weekday, workedHours, type LeaveKind } from "@/lib/hr";
import MyRequests from "./MyRequests";
import MyReviews from "./MyReviews";
import MyInterviews from "./MyInterviews";
import { Flash, PageTitle, Status } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import LeaveRequest from "./LeaveRequest";
import Claims from "./Claims";
import CheckIn from "./CheckIn";
import MyPay from "./MyPay";
import MyExit from "./MyExit";
import MyThings from "./MyThings";

// Every team member's own HR page: check in/out, leave balances, apply for leave, their requests,
// leave waiting for their approval (people who report to them), this month's attendance and coming holidays.
export default async function MyHr({ sp }: { sp: { ok?: string; error?: string; claim?: string; s?: string } }) {
  const { user, profile } = await requireStaff();
  const sb = await createClient();
  const today = todayIST(), here = meFor(profile.role);
  const [s, bal, { data: rows }, { data: mine }, { data: asks }, { data: hols }, { data: boss }, { data: dept }, { data: news }] = await Promise.all([
    hrSettings(), balances(user.id),
    sb.from("staff_attendance").select("*").eq("user_id", user.id).gte("day", `${today.slice(0, 7)}-01`).order("day", { ascending: false }),
    sb.from("leave_requests").select("*").eq("user_id", user.id).order("from_day", { ascending: false }).limit(20),
    sb.from("leave_requests").select("*").eq("manager_id", user.id).eq("status", "manager").order("from_day"),
    sb.from("holidays").select("*").gte("day", today).order("day").limit(6),
    profile.reports_to ? sb.from("profiles").select("full_name, email").eq("id", profile.reports_to).maybeSingle() : Promise.resolve({ data: null }),
    profile.department_id ? sb.from("departments").select("name").eq("id", profile.department_id).maybeSingle() : Promise.resolve({ data: null }),
    sb.from("announcements").select("id, title, body, created_at, until").eq("audience", "staff").or(`until.is.null,until.gte.${today}`).order("created_at", { ascending: false }).limit(5),
  ]);
  const { data: people } = asks?.length ? await sb.from("profiles").select("id, full_name, email").in("id", asks.map((a) => a.user_id)) : { data: [] };
  const t = (rows ?? []).find((r) => r.day === today);
  const holidayToday = (hols ?? []).find((h) => h.day === today);
  const offToday = s.weekOff.includes(weekday(today));
  const approver = boss ? boss.full_name || boss.email : null;

  return (
    <>
      <PageTitle title="My HR" sub={`Check in when you start and check out when you leave. Leave goes to ${approver ? `${approver} (your manager), then HR` : "HR"} for approval.`} />
      {sp.claim || sp.s ? null : <Flash ok={sp.ok} error={sp.error} />}
      {news?.length ? <section id="announcements" className="mb-6 space-y-2 scroll-mt-6">{news.map((a) => (
        <div key={a.id} className="rounded-2xl border border-brand-100 bg-brand-50/60 p-4"><p className="font-semibold text-navy">{a.title}</p><p className="mt-1 whitespace-pre-line text-sm text-slate-700">{a.body}</p>
          <p className="muted mt-1 text-xs">From HR · {niceDay(a.created_at.slice(0, 10))}</p></div>))}</section> : null}
      <MyThings id={user.id} role={profile.role} dept={profile.department_id} />

      <div className="mb-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <section className="card">
          <h2 className="font-bold text-navy">Today · {niceDay(today)}</h2>
          {holidayToday || offToday ? <p className="muted mt-1 text-sm">{holidayToday ? `Holiday: ${holidayToday.name}.` : "Weekly off."} You can still check in if you&apos;re working.</p> : null}
          {!t?.check_in ? <CheckIn office={!!s.office} />
            : !t.check_out ? <div className="mt-4 flex flex-wrap items-center gap-3">
              <p className="w-full text-sm">Checked in at <b>{istTime(t.check_in)}</b>{t.wfh ? " · from home" : ""}{isLate(t.check_in, s) ? <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">Late</span> : null}
                {t.break_start ? <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-xs text-sky-800">On a break since {istTime(t.break_start)}</span> : t.break_minutes ? <span className="muted ml-2 text-xs">Breaks so far: {t.break_minutes} min</span> : null}</p>
              <form action={toggleBreak}><button className={t.break_start ? "btn" : "btn-ghost"}>{t.break_start ? "End break" : "Start break"}</button></form>
              <form action={checkOut}><button className={t.break_start ? "btn-ghost" : "btn"}>Check out</button></form></div>
              : <p className="mt-4 text-sm">Done for today: in at <b>{istTime(t.check_in)}</b>, out at <b>{istTime(t.check_out)}</b> · {fmtHours(workedHours(t))} worked{t.break_minutes ? ` (${t.break_minutes} min of breaks left out)` : ""}{t.wfh ? " · from home" : ""}
                {isEarly(t.check_out, s) ? <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">Left early</span> : null}</p>}
          <p className="muted mt-3 text-xs">Office hours are {s.start}–{s.end}; check-ins after {s.grace} minutes count as late, check-outs before {s.end} as leaving early. Forgot to check in or out? <a href="#requests" className="underline">Ask HR to fix it</a>.</p>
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
          {rows?.length ? <table className="table mt-2"><thead><tr><th>Day</th><th>In</th><th>Out</th><th>Break</th><th>Worked</th></tr></thead><tbody>{rows.map((r) => (
            <tr key={r.day}><td>{niceDay(r.day)}{r.wfh ? <span className="ml-2 text-xs text-slate-500">from home</span> : null}</td>
              <td>{istTime(r.check_in)}{r.check_in && isLate(r.check_in, s) ? <span className="ml-1 text-xs text-amber-700">late</span> : null}</td><td>{istTime(r.check_out)}{isEarly(r.check_out, s) ? <span className="ml-1 text-xs text-amber-700">early</span> : null}</td><td>{r.break_minutes ? `${r.break_minutes} min` : "-"}</td><td>{fmtHours(workedHours(r))}</td></tr>
          ))}</tbody></table> : <p className="muted mt-2 text-sm">No check-ins this month yet.</p>}
        </section>
        <section className="card">
          <h2 className="font-bold text-navy">Coming holidays</h2>
          {hols?.length ? <ul className="mt-2 space-y-1.5 text-sm">{hols.map((h) => <li key={h.day} className="flex justify-between gap-3"><span>{h.name}</span><span className="text-slate-500">{niceDay(h.day)}</span></li>)}</ul>
            : <p className="muted mt-2 text-sm">HR hasn&apos;t added any yet.</p>}
        </section>
      </div>
      <Claims me={user.id} flash={sp.claim ? <Flash ok={sp.ok} error={sp.error} /> : null} />
      <MyRequests me={user.id} today={today} flash={sp.s === "requests" ? <Flash ok={sp.ok} error={sp.error} /> : null} />
      <MyInterviews me={user.id} flash={sp.s === "interviews" ? <Flash ok={sp.ok} error={sp.error} /> : null} />
      <MyReviews me={user.id} here={here} sp={sp} />
      <MyPay me={user.id} />

      <section id="profile" className="card mt-6 max-w-3xl scroll-mt-6">
        <h2 className="font-bold text-navy">My profile</h2>
        {sp.s === "profile" ? <div className="mt-3"><Flash ok={sp.ok} error={sp.error} /></div> : null}
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">{([
          ["Employee ID", profile.employee_code], ["Department", dept?.name], ["Designation", profile.designation], ["Reports to", approver ?? "Admin"],
          ["Joined on", profile.joined_on ? niceDay(profile.joined_on) : null], ["Employment", `${EMPLOYMENT_TYPES[profile.employment_type as keyof typeof EMPLOYMENT_TYPES] ?? profile.employment_type} · ${EMPLOYMENT_STATUS[profile.employment_status as keyof typeof EMPLOYMENT_STATUS] ?? profile.employment_status}`],
          ["Work location", profile.work_location], ["Email", profile.email],
        ] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-line py-1.5"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{v || "-"}</dd></div>)}</dl>
        <p className="muted mt-2 text-xs">HR keeps your work details. Something wrong? Tell HR.</p>
        <form action={saveMyProfile} className="mt-4 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
          <label className="block"><span className="label">Phone</span><input className="input" name="phone" type="tel" defaultValue={profile.phone ?? ""} maxLength={20} /></label>
          <label className="block"><span className="label">Date of birth</span><input className="input" name="date_of_birth" type="date" defaultValue={profile.date_of_birth ?? ""} /></label>
          <label className="block"><span className="label">City</span><input className="input" name="city" defaultValue={profile.city ?? ""} maxLength={80} /></label>
          <label className="block sm:col-span-2"><span className="label">Address</span><textarea className="input min-h-16" name="address" defaultValue={profile.address ?? ""} maxLength={300} /></label>
          <label className="block"><span className="label">Emergency contact</span><input className="input" name="emergency_name" defaultValue={profile.emergency_name ?? ""} maxLength={80} placeholder="Name" /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="label">Relation</span><input className="input" name="emergency_relation" defaultValue={profile.emergency_relation ?? ""} maxLength={40} placeholder="e.g. Mother" /></label>
            <label className="block"><span className="label">Their phone</span><input className="input" name="emergency_phone" type="tel" defaultValue={profile.emergency_phone ?? ""} maxLength={20} /></label>
          </div>
          <div className="sm:col-span-2"><button className="btn">Save my details</button></div>
        </form>
      </section>
      <StaffDocs userId={user.id} me={user.id} isHr={false} back={here} flash={sp.s === "documents" ? <Flash ok={sp.ok} error={sp.error} /> : null} />
      <MyExit me={user.id} notice={s.notice} flash={sp.s === "exit" ? <Flash ok={sp.ok} error={sp.error} /> : null} />
    </>
  );
}
