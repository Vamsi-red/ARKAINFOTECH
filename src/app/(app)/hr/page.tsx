import type { Metadata } from "next";
import Link from "next/link";
import { requireHr } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { addDays, hrSettings, isLate, istTime, JOINING_STEPS, LEAVE_KINDS, niceDay, OPEN_STAGES, STAFF_ROLES, STAGES, weekday, type LeaveKind, type Stage } from "@/lib/hr";
import { createAdminClient } from "@/lib/supabase/admin";
import { getContent } from "@/lib/content";
import { PageTitle, Stat } from "@/components/app/ui";
import { daysToBirthday } from "@/lib/org";

export const metadata: Metadata = { title: "HR" };

export default async function HrHome() {
  await requireHr();
  const sb = await createClient();
  const today = todayIST(), week = addDays(today, 7);
  const [s, { data: staff }, { data: att }, { data: away }, { data: open }, { data: hols }, { data: reqs }, { data: cands }, { data: revs }, { jobs }, { count: vacant }] = await Promise.all([
    hrSettings(),
    sb.from("profiles").select("id, full_name, email, employment_status, joined_on, created_at, date_of_birth").in("role", [...STAFF_ROLES]).neq("role", "admin").eq("is_demo", false).order("full_name"),
    sb.from("staff_attendance").select("user_id, check_in, check_out, wfh").eq("day", today),
    sb.from("leave_requests").select("user_id, kind, from_day, to_day, half_day").eq("status", "approved").lte("from_day", week).gte("to_day", today).order("from_day"),
    sb.from("leave_requests").select("status").in("status", ["manager", "hr"]),
    sb.from("holidays").select("*").gte("day", today).order("day").limit(4),
    sb.from("hr_requests").select("id").eq("status", "open"),
    sb.from("candidates").select("stage").in("stage", OPEN_STAGES),
    sb.from("reviews").select("user_id, period, due_on, status").neq("status", "done").order("due_on"),
    getContent(), createAdminClient().from("vacancies").select("id", { count: "exact", head: true }),
  ]);
  const people = staff ?? [];
  const name = (id: string) => { const p = people.find((x) => x.id === id); return p ? p.full_name || p.email || "-" : "-"; };
  const inToday = (att ?? []).filter((a) => a.check_in);
  const offToday = (away ?? []).filter((l) => l.from_day <= today && l.kind !== "wfh");
  const working = !s.weekOff.includes(weekday(today)) && !(hols ?? []).some((h) => h.day === today);
  const missing = working ? people.filter((p) => !inToday.some((a) => a.user_id === p.id) && !offToday.some((l) => l.user_id === p.id && !l.half_day)) : [];
  const waitingHr = (open ?? []).filter((r) => r.status === "hr").length, waitingMgr = (open ?? []).filter((r) => r.status === "manager").length;
  const probation = people.filter((p) => p.employment_status === "probation");
  const joined = people.map((p) => ({ ...p, on: p.joined_on ?? p.created_at.slice(0, 10) })).filter((p) => p.on >= addDays(today, -30)).sort((a, b) => b.on.localeCompare(a.on));
  const STEPS = Object.keys(JOINING_STEPS).length;
  const { data: steps } = joined.length ? await sb.from("onboarding_steps").select("user_id").in("user_id", joined.map((p) => p.id)) : { data: [] };
  const birthdays = people.filter((p) => p.date_of_birth).map((p) => ({ ...p, in: daysToBirthday(p.date_of_birth!, today) })).filter((p) => p.in <= 30).sort((a, b) => a.in - b.in);
  const noDob = people.filter((p) => !p.date_of_birth).length;
  const count = (st: string) => people.filter((p) => p.employment_status === st).length;
  const stepsDone = (id: string) => (steps ?? []).filter((x) => x.user_id === id).length;
  const overdue = (revs ?? []).filter((r) => r.due_on < today);
  const joiningLeft = joined.filter((p) => stepsDone(p.id) < STEPS);
  const offered = (cands ?? []).filter((c) => c.stage === "offered").length;
  // what HR has to act on, most urgent first; only the ones with something waiting show
  const todo: [number, string, string, string, string?][] = [
    [waitingHr, "leave request to approve", "leave requests to approve", "/hr/leave", waitingMgr ? `${waitingMgr} more with managers` : undefined],
    [reqs?.length ?? 0, "request to answer", "requests to answer", "/hr/requests"],
    [overdue.length, "review overdue", "reviews overdue", "/hr/reviews"],
    [joiningLeft.length, "new joiner with joining steps left", "new joiners with joining steps left", joiningLeft.length === 1 ? `/hr/employees/${joiningLeft[0].id}#joining` : "/hr/employees"],
    [offered, "offer waiting for an answer", "offers waiting for an answer", "/hr/hiring"],
  ];
  const due = todo.filter(([n]) => n > 0);
  return (
    <>
      <PageTitle title="HR" sub={`${niceDay(today)} · ${working ? `office starts ${s.start}` : "not a working day"}`} />
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-bold text-navy">Needs you</h2>
          {due.length ? <ul className="mt-2 divide-y divide-line">{due.map(([n, one, many, href, hint]) => (
            <li key={one}><Link href={href} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-brand-600">
              <span><b className="text-navy">{n}</b> {n === 1 ? one : many}{hint ? <span className="muted"> · {hint}</span> : null}</span><span className="text-brand-600">Open</span></Link></li>))}</ul>
            : <p className="muted mt-2 text-sm">Nothing waiting for you. All clear.</p>}
        </section>
        <section className="card">
          <h2 className="font-bold text-navy">Not checked in yet{working && missing.length ? ` (${missing.length})` : ""}</h2>
          {!working ? <p className="muted mt-2 text-sm">Today isn&apos;t a working day.</p> : missing.length ? <ul className="mt-2 flex flex-wrap gap-2">{missing.map((p) => <li key={p.id} className="rounded-full px-3 py-1 text-sm ring-1 ring-line">{p.full_name || p.email}</li>)}</ul>
            : <p className="muted mt-2 text-sm">Everyone is in or on leave.</p>}
          <p className="mt-3 text-sm"><Link href="/hr/attendance" className="text-brand-600 underline">Today&apos;s register</Link></p>
        </section>
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Team" value={<Link href="/hr/employees" className="hover:underline">{people.length}</Link>} hint={`${count("active")} active · ${count("probation")} probation${count("notice") ? ` · ${count("notice")} on notice` : ""}`} />
        <Stat label="In today" value={inToday.length} hint={`${inToday.filter((a) => isLate(a.check_in!, s)).length} late · ${inToday.filter((a) => a.wfh).length} from home`} />
        <Stat label="On leave today" value={offToday.length} />
        <Stat label="Hiring" value={<Link href="/hr/hiring" className="hover:underline">{cands?.length ?? 0} candidates</Link>}
          hint={`${jobs.length + (vacant ?? 0)} open positions · ${(["interview", "offered"] as Stage[]).map((st) => `${(cands ?? []).filter((c) => c.stage === st).length} ${STAGES[st].toLowerCase()}`).join(" · ")}`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-bold text-navy">In today</h2>
          {inToday.length ? <ul className="mt-2 space-y-1.5 text-sm">{inToday.map((a) => (
            <li key={a.user_id} className="flex justify-between gap-2"><span>{name(a.user_id)}{a.wfh ? <span className="text-slate-500"> · from home</span> : null}</span>
              <span className={isLate(a.check_in!, s) ? "text-amber-700" : "text-slate-500"}>{istTime(a.check_in)}{a.check_out ? ` – ${istTime(a.check_out)}` : ""}</span></li>))}</ul>
            : <p className="muted mt-2 text-sm">No check-ins yet today.</p>}
        </section>
        <section className="card">
          <h2 className="font-bold text-navy">Away in the next 7 days</h2>
          {away?.length ? <ul className="mt-2 space-y-1.5 text-sm">{away.map((l, i) => (
            <li key={i} className="flex flex-wrap justify-between gap-2"><span><b>{name(l.user_id)}</b> · {LEAVE_KINDS[l.kind as LeaveKind]}{l.half_day ? " (half day)" : ""}</span><span className="text-slate-500">{l.from_day === l.to_day ? niceDay(l.from_day) : `${niceDay(l.from_day)} – ${niceDay(l.to_day)}`}</span></li>))}</ul>
            : <p className="muted mt-2 text-sm">No one has approved leave this week.</p>}
        </section>
        <section className="card space-y-4">
          <div><h2 className="font-bold text-navy">New joiners <span className="font-normal text-slate-500">(last 30 days)</span></h2>
            {joined.length ? <ul className="mt-1 space-y-1 text-sm">{joined.map((p) => { const n = stepsDone(p.id); return <li key={p.id} className="flex justify-between gap-2"><Link href={`/hr/employees/${p.id}#joining`} className="hover:underline">{p.full_name || p.email}</Link><span className="text-slate-500">{niceDay(p.on)} · <span className={n < STEPS ? "text-amber-700" : "text-emerald-700"}>{n}/{STEPS} joining steps</span></span></li>; })}</ul>
              : <p className="muted mt-1 text-sm">No one.</p>}</div>
          <div><h2 className="font-bold text-navy">On probation</h2>
            <p className="mt-1 text-sm">{probation.length ? probation.map((p) => p.full_name || p.email).join(", ") : <span className="muted">No one.</span>}</p></div>
          <div><h2 className="font-bold text-navy">Reviews coming up</h2>
            {revs?.length ? <ul className="mt-1 space-y-1 text-sm">{revs.slice(0, 6).map((r, i) => <li key={i} className="flex justify-between gap-2"><span>{name(r.user_id)} <span className="text-slate-500">· {r.status === "self" ? "self-assessment" : "manager's review"}</span></span>
              <span className={r.due_on < today ? "font-semibold text-red-700" : "text-slate-500"}>{niceDay(r.due_on)}</span></li>)}</ul>
              : <p className="muted mt-1 text-sm">None open. <Link href="/hr/reviews#start" className="text-brand-600 underline">Start reviews</Link></p>}</div>
        </section>
        <section className="card space-y-4">
          <div><h2 className="font-bold text-navy">Coming holidays</h2>
            {hols?.length ? <ul className="mt-2 space-y-1.5 text-sm">{hols.map((h) => <li key={h.day} className="flex justify-between gap-2"><span>{h.name}</span><span className="text-slate-500">{niceDay(h.day)}</span></li>)}</ul>
              : <p className="muted mt-2 text-sm">None added. <Link href="/hr/holidays" className="text-brand-600 underline">Add holidays</Link></p>}</div>
          <div><h2 className="font-bold text-navy">Birthdays <span className="font-normal text-slate-500">(next 30 days)</span></h2>
            {birthdays.length ? <ul className="mt-1 space-y-1 text-sm">{birthdays.map((p) => <li key={p.id} className="flex justify-between gap-2"><span>{p.full_name || p.email}</span>
              <span className={p.in === 0 ? "font-semibold text-emerald-700" : "text-slate-500"}>{p.in === 0 ? "Today" : niceDay(addDays(today, p.in))}</span></li>)}</ul>
              : <p className="muted mt-1 text-sm">None coming up.</p>}
            {noDob ? <p className="muted mt-1 text-xs">{noDob} {noDob === 1 ? "person hasn't" : "people haven't"} added a date of birth (My HR → My profile, or their page under Employees).</p> : null}</div>
        </section>
      </div>
    </>
  );
}
