import type { Metadata } from "next";
import Link from "next/link";
import { requireHr } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { saveAttendance } from "@/app/actions/hr";
import { addDays, attendanceMonth, fmtHours, hrSettings, isDay, isEarly, isLate, istClock, istTime, isHalfDay, niceDay, STAFF_ROLES, weekday, workedHours, distance } from "@/lib/hr";
import { Flash, PageTitle, Downloads } from "@/components/app/ui";

export const metadata: Metadata = { title: "Attendance" };
const TONE = { Present: "bg-emerald-50 text-emerald-700", Late: "bg-amber-50 text-amber-800", "On leave": "bg-violet-50 text-violet-700", Absent: "bg-red-50 text-red-700" } as Record<string, string>;

export default async function Attendance({ searchParams }: { searchParams: Promise<{ day?: string; month?: string; ok?: string; error?: string }> }) {
  await requireHr();
  const sp = await searchParams, today = todayIST();
  const day = isDay(sp.day) && sp.day <= today ? sp.day : today;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : day.slice(0, 7);
  const sb = await createClient();
  const [s, summary, { data: staff }, { data: rows }, { data: leave }, { data: hol }] = await Promise.all([
    hrSettings(), attendanceMonth(month),
    sb.from("profiles").select("id, full_name, email, employee_code, joined_on, created_at").in("role", [...STAFF_ROLES]).neq("role", "admin").eq("is_demo", false).order("full_name"),
    sb.from("staff_attendance").select("*").eq("day", day),
    sb.from("leave_requests").select("user_id, kind, half_day").eq("status", "approved").lte("from_day", day).gte("to_day", day),
    sb.from("holidays").select("name").eq("day", day).maybeSingle(),
  ]);
  const off = hol ? `Holiday: ${hol.name}` : s.weekOff.includes(weekday(day)) ? "Weekly off" : null;
  const status = (id: string, joined: string) => {
    const r = rows?.find((x) => x.user_id === id), l = leave?.find((x) => x.user_id === id && x.kind !== "wfh");
    if (r?.check_in) return !l?.half_day && isHalfDay(r, s) ? "Half day" : isLate(r.check_in, s) ? "Late" : "Present";
    if (l) return l.half_day ? "Half-day leave" : "On leave";
    if (day < joined) return "Not joined yet";
    if (off) return off.startsWith("Holiday") ? "Holiday" : "Weekly off";
    return day < today ? "Absent" : "Not in yet";
  };
  const prevMonth = addDays(`${month}-01`, -1).slice(0, 7), nextMonth = addDays(`${month}-28`, 7).slice(0, 7);

  return (
    <>
      <PageTitle title="Attendance" sub={`${niceDay(day)}${off ? ` · ${off}` : ""}. Times are IST. Late = in after ${s.start} plus ${s.grace} min; early = out before ${s.end}. Correct a day with Edit (clearing both times removes it). Requests from the team to fix a day are under Requests.`} />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link className="btn-ghost !h-10" href={`/hr/attendance?day=${addDays(day, -1)}`}>← Previous day</Link>
        <form className="flex items-center gap-2"><input className="input !h-10" type="date" name="day" defaultValue={day} max={today} aria-label="Day" /><button className="btn-ghost !h-10">Show</button></form>
        {day < today ? <Link className="btn-ghost !h-10" href={`/hr/attendance?day=${addDays(day, 1)}`}>Next day →</Link> : null}
        {day !== today ? <Link className="text-sm text-brand-600 underline" href="/hr/attendance">Today</Link> : null}
      </div>
      <div className="card mb-8 overflow-x-auto p-0"><table className="table">
        <thead><tr><th>Name</th><th>Status</th><th>In</th><th>Out</th><th>Break</th><th>Worked</th><th></th></tr></thead>
        <tbody>{(staff ?? []).map((p) => {
          const r = rows?.find((x) => x.user_id === p.id), st = status(p.id, p.joined_on ?? p.created_at.slice(0, 10));
          return <tr key={p.id}>
            <td><Link href={`/hr/employees/${p.id}`} className="font-semibold text-navy hover:underline">{p.full_name || p.email}</Link><p className="muted text-xs">{p.employee_code}</p></td>
            <td><span className={`pill ${TONE[st] ?? "bg-slate-100 text-slate-600"}`}>{st}</span>{r?.wfh ? <p className="mt-1 text-xs text-slate-500">from home</p> : null}{r?.note ? <p className="mt-1 text-xs text-slate-500">“{r.note}”</p> : null}</td>
            <td>{istTime(r?.check_in ?? null)}{r?.check_in_distance != null ? <p className="text-xs text-slate-500" title="How far from the office they checked in">{distance(r.check_in_distance)} away</p> : null}</td>
            <td>{istTime(r?.check_out ?? null)}{r && isEarly(r.check_out, s) && !leave?.some((x) => x.user_id === p.id && x.half_day) ? <span className="ml-1 rounded-full bg-amber-50 px-1.5 text-xs text-amber-800">early</span> : null}</td>
            <td>{r?.break_start ? <span className="text-xs text-sky-700">on a break</span> : r?.break_minutes ? `${r.break_minutes} min` : "-"}</td><td>{r ? fmtHours(workedHours(r)) : "-"}</td>
            <td><details><summary className="cursor-pointer text-sm text-brand-600 underline">Edit</summary>
              <form action={saveAttendance} className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="user_id" value={p.id} /><input type="hidden" name="day" value={day} />
                <label className="block"><span className="label">In</span><input className="input !h-9 w-28" type="time" name="check_in" defaultValue={r?.check_in ? istClock(r.check_in) : ""} /></label>
                <label className="block"><span className="label">Out</span><input className="input !h-9 w-28" type="time" name="check_out" defaultValue={r?.check_out ? istClock(r.check_out) : ""} /></label>
                <label className="flex h-9 items-center gap-1 text-sm"><input type="checkbox" name="wfh" defaultChecked={r?.wfh} /> Home</label>
                <input className="input !h-9 w-44" name="note" maxLength={300} defaultValue={r?.note ?? ""} placeholder="Note" aria-label="Note" />
                <button className="btn !h-9">Save</button></form></details></td>
          </tr>;
        })}</tbody></table></div>

      <section className="card overflow-x-auto">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className="font-bold text-navy">Month: {new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}</h2>
          <Link className="text-sm text-brand-600 underline" href={`/hr/attendance?day=${day}&month=${prevMonth}`}>← {prevMonth}</Link>
          {nextMonth <= today.slice(0, 7) ? <Link className="text-sm text-brand-600 underline" href={`/hr/attendance?day=${day}&month=${nextMonth}`}>{nextMonth} →</Link> : null}
          <span className="ml-auto flex gap-2"><Downloads className="btn-ghost !h-9" href={`/hr/attendance/export?month=${month}`} label="Download CSV" /></span>
        </div>
        <table className="table"><thead><tr><th>Name</th><th>Department</th><th>Present</th><th>Late</th><th>Left early</th><th>Half day</th><th>From home</th><th>Leave</th><th>Absent</th></tr></thead>
          <tbody>{summary.map((r) => <tr key={r.id}><td className="font-semibold">{r.name}<p className="muted text-xs font-normal">{r.code}</p></td><td>{r.dept || "-"}</td><td>{r.present}</td><td>{r.late}</td><td>{r.early}</td><td>{r.half}</td><td>{r.wfh}</td><td>{r.leave}</td>
            <td className={r.absent ? "font-semibold text-red-700" : ""}>{r.absent}</td></tr>)}</tbody></table>
        <p className="muted mt-2 text-xs">Absent = working days before today with no check-in and no approved leave, counted from the joining date. Half day = worked under half the office day ({s.start} to {s.end}) without half-day leave; payroll counts it as half a day of loss of pay.</p>
      </section>
    </>
  );
}
