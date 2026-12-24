import type { Metadata } from "next";
import Link from "next/link";
import { requireHr } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { addDays, hrSettings, isLate, istTime, LEAVE_KINDS, niceDay, STAFF_ROLES, weekday, type LeaveKind } from "@/lib/hr";
import { PageTitle, Stat } from "@/components/app/ui";

export const metadata: Metadata = { title: "HR" };

export default async function HrHome() {
  await requireHr();
  const sb = await createClient();
  const today = todayIST(), week = addDays(today, 7);
  const [s, { data: staff }, { data: att }, { data: away }, { data: open }, { data: hols }] = await Promise.all([
    hrSettings(),
    sb.from("profiles").select("id, full_name, email, employment_status, joined_on, created_at").in("role", [...STAFF_ROLES]).neq("role", "admin").eq("is_demo", false).order("full_name"),
    sb.from("staff_attendance").select("user_id, check_in, check_out, wfh").eq("day", today),
    sb.from("leave_requests").select("user_id, kind, from_day, to_day, half_day").eq("status", "approved").lte("from_day", week).gte("to_day", today).order("from_day"),
    sb.from("leave_requests").select("status").in("status", ["manager", "hr"]),
    sb.from("holidays").select("*").gte("day", today).order("day").limit(4),
  ]);
  const people = staff ?? [];
  const name = (id: string) => { const p = people.find((x) => x.id === id); return p ? p.full_name || p.email || "-" : "-"; };
  const inToday = (att ?? []).filter((a) => a.check_in);
  const offToday = (away ?? []).filter((l) => l.from_day <= today && l.kind !== "wfh");
  const working = !s.weekOff.includes(weekday(today)) && !(hols ?? []).some((h) => h.day === today);
  const missing = working ? people.filter((p) => !inToday.some((a) => a.user_id === p.id) && !offToday.some((l) => l.user_id === p.id && !l.half_day)) : [];
  const waitingHr = (open ?? []).filter((r) => r.status === "hr").length, waitingMgr = (open ?? []).filter((r) => r.status === "manager").length;
  const probation = people.filter((p) => p.employment_status === "probation");
  const joined = people.filter((p) => (p.joined_on ?? p.created_at.slice(0, 10)).startsWith(today.slice(0, 7)));

  return (
    <>
      <PageTitle title="HR" sub={`${niceDay(today)} · ${working ? `office starts ${s.start}` : "not a working day"}`} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Team" value={people.length} hint="not counting admins" />
        <Stat label="In today" value={inToday.length} hint={`${inToday.filter((a) => isLate(a.check_in!, s)).length} late · ${inToday.filter((a) => a.wfh).length} from home`} />
        <Stat label="On leave today" value={offToday.length} />
        <Stat label="Not in yet" value={working ? missing.length : "-"} hint={working ? undefined : "weekly off or holiday"} />
        <Stat label="Leave to approve" value={<Link href="/hr/leave" className="hover:underline">{waitingHr}</Link>} hint={waitingMgr ? `${waitingMgr} more with managers` : undefined} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-bold text-navy">Not checked in yet</h2>
          {!working ? <p className="muted mt-2 text-sm">Today isn&apos;t a working day.</p> : missing.length ? <ul className="mt-2 flex flex-wrap gap-2">{missing.map((p) => <li key={p.id} className="rounded-full px-3 py-1 text-sm ring-1 ring-line">{p.full_name || p.email}</li>)}</ul>
            : <p className="muted mt-2 text-sm">Everyone is in or on leave.</p>}
          <p className="mt-3 text-sm"><Link href="/hr/attendance" className="text-brand-600 underline">Today&apos;s register</Link></p>
        </section>
        <section className="card">
          <h2 className="font-bold text-navy">Away in the next 7 days</h2>
          {away?.length ? <ul className="mt-2 space-y-1.5 text-sm">{away.map((l, i) => (
            <li key={i} className="flex flex-wrap justify-between gap-2"><span><b>{name(l.user_id)}</b> · {LEAVE_KINDS[l.kind as LeaveKind]}{l.half_day ? " (half day)" : ""}</span><span className="text-slate-500">{l.from_day === l.to_day ? niceDay(l.from_day) : `${niceDay(l.from_day)} – ${niceDay(l.to_day)}`}</span></li>))}</ul>
            : <p className="muted mt-2 text-sm">No one has approved leave this week.</p>}
        </section>
        <section className="card">
          <h2 className="font-bold text-navy">In today</h2>
          {inToday.length ? <ul className="mt-2 space-y-1.5 text-sm">{inToday.map((a) => (
            <li key={a.user_id} className="flex justify-between gap-2"><span>{name(a.user_id)}{a.wfh ? <span className="text-slate-500"> · from home</span> : null}</span>
              <span className={isLate(a.check_in!, s) ? "text-amber-700" : "text-slate-500"}>{istTime(a.check_in)}{a.check_out ? ` – ${istTime(a.check_out)}` : ""}</span></li>))}</ul>
            : <p className="muted mt-2 text-sm">No check-ins yet today.</p>}
        </section>
        <section className="card space-y-4">
          <div><h2 className="font-bold text-navy">Coming holidays</h2>
            {hols?.length ? <ul className="mt-2 space-y-1.5 text-sm">{hols.map((h) => <li key={h.day} className="flex justify-between gap-2"><span>{h.name}</span><span className="text-slate-500">{niceDay(h.day)}</span></li>)}</ul>
              : <p className="muted mt-2 text-sm">None added. <Link href="/hr/holidays" className="text-brand-600 underline">Add holidays</Link></p>}</div>
          <div><h2 className="font-bold text-navy">On probation</h2>
            <p className="mt-1 text-sm">{probation.length ? probation.map((p) => p.full_name || p.email).join(", ") : <span className="muted">No one.</span>}</p></div>
          <div><h2 className="font-bold text-navy">Joined this month</h2>
            <p className="mt-1 text-sm">{joined.length ? joined.map((p) => p.full_name || p.email).join(", ") : <span className="muted">No one.</span>}</p></div>
        </section>
      </div>
    </>
  );
}
