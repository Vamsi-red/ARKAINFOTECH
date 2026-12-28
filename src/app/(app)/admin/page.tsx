import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageTitle, Stat, Status, paise, when } from "@/components/app/ui";
import { findEnquiries, todayIST } from "@/lib/enquiry-query";
import { contentHealth } from "@/lib/content-health";
import { allRows, financeYear, fyLabel, fyOf, monthLabel } from "@/lib/accounts";
import { addDays, hrSettings, isLate, niceDay, probationEnd, STAFF_ROLES, weekday } from "@/lib/hr";
import HealthList from "@/components/app/HealthList";
import { STAGES, STAGE_LABEL, WORKING_STAGES } from "@/lib/stages";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Command center" };
const daysAgo = (n: number) => new Date(Date.now() - n * 864e5).toISOString();
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

// The founder's view: money, sales, people and learning, each department, and what needs attention today.
export default async function AdminHome() {
  const { profile } = await requireAdmin();
  const db = createAdminClient(); // admins see everything; reads only
  const today = todayIST(), month = today.slice(0, 7), week = addDays(today, 7), fy = fyOf(today), monthStart = `${month}-01T00:00:00+05:30`;
  const head = { count: "exact", head: true } as const;
  const count = (q: PromiseLike<{ count: number | null }>) => q.then((r) => r.count ?? 0);
  const [fin, s, students, students30, leads, leadsWeek, leadsMonth, waiting24, noFollowUp, enrolments, stageCounts, leads90, dueLeads, fees, starting,
    activeBatches, classesWeek, courses, staff, att, usesCheckIn, away, holidayToday, leaveWaiting, discounts, cash, claims, refunds, openTasks, lateTasks,
    meetingsToday, depts, placedFy, openOpenings, placeInterviews, broadcastsMonth, paidByCourse, recentEnq, recentPay, issues, ticketsOpen, postsWaiting, batchAsks] = await Promise.all([
    financeYear(fy),
    hrSettings(),
    count(db.from("profiles").select("id", head).eq("role", "student")),
    count(db.from("profiles").select("id", head).eq("role", "student").gte("created_at", daysAgo(30))),
    count(db.from("enquiries").select("id", head)),
    count(db.from("enquiries").select("id", head).gte("created_at", daysAgo(7))),
    count(db.from("enquiries").select("id", head).gte("created_at", monthStart)),
    count(db.from("enquiries").select("id", head).eq("status", "new").lt("created_at", daysAgo(1))),
    count(db.from("enquiries").select("id", head).in("status", WORKING_STAGES).is("next_follow_up", null)),
    count(db.from("enrolments").select("id", head).eq("status", "active")),
    Promise.all(STAGES.map((st) => count(db.from("enquiries").select("id", head).eq("status", st)))),
    allRows((a, b) => db.from("enquiries").select("channel, status").gte("created_at", daysAgo(90)).order("id").range(a, b)),
    findEnquiries({ due: "1" }, 8, profile.id),
    allRows((a, b) => db.from("instalments").select("amount, due_on").is("payment_id", null).order("id").range(a, b)),
    db.from("batches").select("id, name, starts_on, courses(title)").gte("starts_on", today).lte("starts_on", week).order("starts_on").then((r) => r.data ?? []),
    count(db.from("batches").select("id", head).lte("starts_on", today).or(`ends_on.is.null,ends_on.gte.${today}`)),
    count(db.from("class_sessions").select("id", head).is("cancelled_at", null).gte("starts_at", new Date().toISOString()).lt("starts_at", `${week}T00:00:00+05:30`)),
    db.from("courses").select("id, title, published, review_at").order("sort_order").then((r) => r.data ?? []),
    db.from("profiles").select("id, full_name, email, role, department_id, employment_status, joined_on").in("role", [...STAFF_ROLES]).eq("is_demo", false).then((r) => r.data ?? []),
    db.from("staff_attendance").select("user_id, check_in").eq("day", today).not("check_in", "is", null).then((r) => r.data ?? []),
    // people who use check-in (in at least once in 14 days), so a team that doesn't use it isn't flagged as absent
    db.from("staff_attendance").select("user_id").not("check_in", "is", null).gte("day", addDays(today, -14)).lt("day", today).then((r) => new Set((r.data ?? []).map((a) => a.user_id))),
    db.from("leave_requests").select("user_id, kind, half_day").eq("status", "approved").lte("from_day", today).gte("to_day", today).then((r) => r.data ?? []),
    count(db.from("holidays").select("day", head).eq("day", today)),
    count(db.from("leave_requests").select("id", head).in("status", ["manager", "hr"])),
    count(db.from("registration_links").select("code", head).eq("approval", "needed").eq("cancelled", false)),
    count(db.from("cash_logs").select("id", head).eq("status", "pending")),
    count(db.from("expenses").select("id", head).eq("status", "submitted")),
    count(db.from("refunds").select("id", head).eq("status", "pending")),
    count(db.from("tasks").select("id", head).neq("status", "done")),
    count(db.from("tasks").select("id", head).neq("status", "done").lt("due_on", today)),
    count(db.from("meetings").select("id", head).gte("starts_at", `${today}T00:00:00+05:30`).lte("starts_at", `${today}T23:59:59+05:30`)),
    db.from("departments").select("id, name, head_id").order("sort_order").then((r) => r.data ?? []),
    count(db.from("placements").select("id", head).gte("offer_date", `${fy}-04-01`)),
    count(db.from("openings").select("id", head).eq("status", "open")),
    count(db.from("placement_interviews").select("id", head).eq("result", "pending").gte("at", new Date().toISOString()).lt("at", `${week}T23:59:59+05:30`)),
    count(db.from("broadcasts").select("id", head).gte("created_at", monthStart)),
    allRows((a, b) => db.from("payments").select("amount, course_id").eq("status", "paid").order("id").range(a, b)),
    db.from("enquiries").select("*, courses(title)").order("created_at", { ascending: false }).limit(6).then((r) => r.data ?? []),
    db.from("payments").select("*, courses(title), profiles!payments_student_id_fkey(full_name, email)").order("created_at", { ascending: false }).limit(6).then((r) => r.data ?? []),
    contentHealth("/admin"),
    count(db.from("tickets").select("id", head).eq("status", "open")),
    count(db.from("posts").select("id", head).not("review_at", "is", null)),
    count(db.from("batch_requests").select("id", head).eq("status", "pending")),
  ]);

  // money (cash basis, same numbers as Accounts)
  const thisMonth = fin.rows.find((r) => r.month === month), lastMonth = fin.rows.find((r) => r.month === addDays(`${month}-01`, -1).slice(0, 7));
  const revenue = fin.total.collected - fin.total.refunds;
  const pendingDues = fees.reduce((a, f) => a + f.amount, 0), overdueFees = fees.filter((f) => f.due_on < today), overdueAmt = overdueFees.reduce((a, f) => a + f.amount, 0);
  // sales
  const won = leads90.filter((e) => e.status === "enrolled").length, conv = pct(won, leads90.length);
  const sources = Object.entries(leads90.reduce<Record<string, { n: number; won: number }>>((acc, r) => {
    const k = r.channel ?? ""; acc[k] ??= { n: 0, won: 0 }; acc[k].n++; if (r.status === "enrolled") acc[k].won++; return acc;
  }, {})).sort((a, b) => b[1].n - a[1].n);
  const topSource = sources.find(([k]) => k);
  // people
  const team = staff.filter((p) => p.role !== "admin"), nm = (p: (typeof staff)[number]) => p.full_name || p.email || "-";
  const inIds = new Set(att.map((a) => a.user_id)), present = team.filter((p) => inIds.has(p.id)).length, late = att.filter((a) => isLate(a.check_in!, s)).length;
  const onLeave = away.filter((l) => l.kind !== "wfh").length, offIds = new Set(away.filter((l) => l.kind !== "wfh" && !l.half_day).map((l) => l.user_id));
  const working = !s.weekOff.includes(weekday(today)) && !holidayToday;
  const notIn = working && isLate(new Date().toISOString(), s) ? team.filter((p) => usesCheckIn.has(p.id) && !inIds.has(p.id) && !offIds.has(p.id)) : [];
  const probation = s.probation > 0 ? team.filter((p) => p.employment_status === "probation" && p.joined_on && probationEnd(p.joined_on, s.probation) <= addDays(today, 30)) : [];
  // learning
  const published = courses.filter((c) => c.published).length, drafts = courses.length - published;
  const coursesWaiting = courses.filter((c) => c.review_at).length;
  const approvals = [[leaveWaiting, "leave request"], [discounts, "discount"], [cash, "cash payment"], [claims, "expense claim"], [refunds, "refund"], [coursesWaiting, "course"], [postsWaiting, "blog post"]] as const;
  const waitingApprovals = approvals.reduce((a, [n]) => a + n, 0);

  const alerts = [
    { n: notIn.length, hot: true, href: "/hr/attendance", text: `not checked in yet: ${notIn.map(nm).join(", ")}` },
    { n: waiting24, hot: true, href: "/admin/enquiries?due=1", text: `new lead${waiting24 === 1 ? "" : "s"} waiting 24h+ for a first call` },
    { n: overdueFees.length, hot: true, href: "/admin/dues", text: `fee instalment${overdueFees.length === 1 ? "" : "s"} overdue (${paise(overdueAmt)})` },
    { n: lateTasks, hot: true, href: "/admin/work?tab=team", text: `task${lateTasks === 1 ? "" : "s"} overdue across the team` },
    { n: ticketsOpen, hot: true, href: "/admin/support", text: `student support request${ticketsOpen === 1 ? "" : "s"} waiting for a reply` },
    { n: batchAsks, href: "/admin/batches#requests", text: `batch change request${batchAsks === 1 ? "" : "s"} waiting` },
    { n: waitingApprovals, href: "/admin/work", text: `approval${waitingApprovals === 1 ? "" : "s"} waiting: ${approvals.filter(([n]) => n).map(([n, w]) => plural(n, w)).join(" · ")}` },
    { n: noFollowUp, href: "/admin/enquiries?view=list&due=none", text: `contacted or interested lead${noFollowUp === 1 ? "" : "s"} with no follow-up date` },
    { n: probation.length, href: "/hr/employees", text: `probation${probation.length === 1 ? "" : "s"} ending within 30 days: ${probation.map((p) => `${nm(p)} (${niceDay(probationEnd(p.joined_on!, s.probation))})`).join(", ")}` },
    { n: starting.length, href: "/admin/batches", text: `batch${starting.length === 1 ? "" : "es"} starting this week: ${starting.map((b) => `${b.courses?.title ?? b.name} (${niceDay(b.starts_on)})`).join(", ")}` },
    { n: placeInterviews, href: "/placement-cell", text: `placement interview${placeInterviews === 1 ? "" : "s"} in the next 7 days` },
    { n: drafts, href: "/admin/courses", text: `course${drafts === 1 ? "" : "s"} not published yet` },
    { n: issues.length, href: "#health", text: `website fix${issues.length === 1 ? "" : "es"} to make` },
  ].filter((a) => a.n);

  const deptCard: Record<string, { href: string; lines: string[] }> = {
    Sales: { href: "/admin/sales", lines: [`${plural(leadsMonth, "new lead")} this month`, `${conv}% of leads became students (90 days)`] },
    Academics: { href: "/admin/batches", lines: [`${plural(activeBatches, "batch", "batches")} running · ${enrolments} active enrolments`, `${plural(classesWeek, "class", "classes")} in the next 7 days`] },
    Content: { href: "/admin/content", lines: [`${published} published · ${plural(drafts, "draft")}`, issues.length ? `${plural(issues.length, "website fix", "website fixes")} to make` : "Website content complete"] },
    HR: { href: "/hr", lines: [working ? `${present} of ${team.length} in today · ${onLeave} on leave` : "Not a working day", `${plural(leaveWaiting, "leave request")} waiting`] },
    Operations: { href: "/admin/work", lines: [`${plural(openTasks, "open task")} · ${lateTasks} overdue`, `${plural(meetingsToday, "meeting")} today`] },
    Finance: { href: "/accounts", lines: [`${paise(thisMonth?.collected ?? 0)} in · ${paise((thisMonth?.expenses ?? 0) + (thisMonth?.refunds ?? 0))} out this month`, `${paise(pendingDues)} in fees still to come`] },
    Placements: { href: "/placement-cell", lines: [`${plural(placedFy, "student")} placed in ${fyLabel(fy)}`, `${plural(openOpenings, "opening")} open · ${plural(placeInterviews, "interview")} this week`] },
    Marketing: { href: "/admin/reports", lines: [topSource ? `Top source: ${topSource[0]} (${topSource[1].n} leads, 90 days)` : "No leads in the last 90 days", `${plural(broadcastsMonth, "broadcast")} sent this month`] },
  };

  const sales = courses.map((c) => { const p = paidByCourse.filter((x) => x.course_id === c.id); return { ...c, n: p.length, amt: p.reduce((a, x) => a + x.amount, 0) }; })
    .filter((c) => c.published || c.n); // drafts nobody bought are noise
  const maxN = Math.max(1, ...sales.map((x) => x.n));
  return (
    <>
      <PageTitle title="Command center" sub={`${niceDay(today)} · money, sales, people and learning at a glance`} />
      <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label={`Revenue · ${fyLabel(fy)}`} value={<span className="whitespace-nowrap">{paise(revenue)}</span>} hint={<><span className="whitespace-nowrap">{paise(fin.total.refunds)}</span> refunded · <span className="whitespace-nowrap">{paise(fin.total.net)}</span> after expenses</>} />
        <Stat label={`Collected · ${monthLabel(month)}`} value={<span className="whitespace-nowrap">{paise(thisMonth?.collected ?? 0)}</span>} hint={lastMonth ? `${paise(lastMonth.collected)} last month` : undefined} />
        <Stat label="Pending dues" value={<a href="/admin/dues" className="whitespace-nowrap hover:underline">{paise(pendingDues)}</a>} hint={overdueAmt ? <b className="text-red-600">{paise(overdueAmt)} overdue</b> : "Nothing overdue"} />
        <Stat label="Leads" value={leads} hint={<><a className="font-semibold text-brand-600 underline" href="/admin/enquiries?view=list&status=new">{stageCounts[0]} new</a> · {leadsWeek} this week</>} />
        <Stat label="Conversion" value={`${conv}%`} hint={`${won} of ${leads90.length} leads in 90 days became students`} />
        <Stat label="Students" value={students} hint={`${enrolments} active enrolments · ${students30} joined in 30 days`} />
        <Stat label="Team in today" value={working ? `${present}/${team.length}` : "-"} hint={working ? `${onLeave} on leave · ${late} late` : `${team.length} employees · not a working day`} />
        <Stat label="Courses · batches" value={`${published} · ${activeBatches}`} hint="published courses · batches running" />
      </div>

      <section className="card mb-8"><h2 className="mb-3 font-bold text-navy">Needs attention</h2>
        {alerts.length ? <ul className="grid gap-x-6 gap-y-2 text-sm lg:grid-cols-2">{alerts.map((a) => (
          <li key={a.href + a.text} className="flex items-start gap-2"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${a.hot ? "bg-red-500" : "bg-amber-400"}`} />
            <a href={a.href} className="hover:underline"><b>{a.n}</b> {a.text}</a></li>))}</ul>
          : <p className="muted">Nothing needs attention right now.</p>}
      </section>

      <h2 className="mb-3 font-bold text-navy">Departments</h2>
      <div className="mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{depts.map((d) => {
        const people = staff.filter((p) => p.department_id === d.id), lead = staff.find((p) => p.id === d.head_id), c = deptCard[d.name];
        return (
          <a key={d.id} href={c?.href ?? "/admin/org"} className="card block hover:ring-2 hover:ring-brand/20">
            <div className="flex items-baseline justify-between gap-2"><h3 className="font-bold text-navy">{d.name}</h3><span className="text-xs text-slate-500">{plural(people.length, "person", "people")}</span></div>
            <p className="text-xs text-slate-500">{lead ? `Head: ${nm(lead)}` : "No head set"}</p>
            {c ? <ul className="mt-3 space-y-1 text-sm text-slate-700">{c.lines.map((l) => <li key={l}>{l}</li>)}</ul> : null}
          </a>);
      })}</div>

      <div className="mb-8 grid gap-6 xl:grid-cols-2">
        <section className="card p-0"><div className="flex items-center justify-between px-5 pt-5"><h2 className="font-bold text-navy">Follow up today</h2>
          <a className="text-sm text-brand-600 underline" href="/admin/enquiries?due=1">All due</a></div>
          {dueLeads.length ? <ul className="mt-2 divide-y divide-line">{dueLeads.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <div><a className="font-semibold text-navy hover:underline" href={`/admin/enquiries/${e.id}`}>{e.name}</a><p className="text-slate-500">{e.courses?.title ?? e.course_label ?? "General"} · {e.phone}</p></div>
              <span className="pill shrink-0 bg-red-50 text-red-700">{e.next_follow_up ? dayLabel(e.next_follow_up) : "waiting 24h+"}</span></li>))}</ul>
            : <p className="muted px-5 pb-5 pt-2">Nothing due. Every lead has been followed up.</p>}
        </section>
        <section className="card overflow-x-auto"><h2 className="mb-3 font-bold text-navy">Leads by source <span className="font-normal text-slate-500">(last 90 days)</span></h2>
          {sources.length ? <table className="table"><thead><tr><th>Source</th><th>Leads</th><th>Became students</th><th>Conversion</th></tr></thead>
            <tbody>{sources.map(([k, v]) => <tr key={k}><td>{k ? <a className="underline-offset-4 hover:underline" href={`/admin/enquiries?view=list&channel=${encodeURIComponent(k)}`}>{k}</a> : <span className="text-slate-500">Not recorded</span>}</td><td>{v.n}</td><td>{v.won}</td><td>{pct(v.won, v.n)}%</td></tr>)}</tbody></table>
            : <p className="muted">Lead sources appear here as enquiries come in.</p>}
        </section>
      </div>
      <div className="mb-8 grid gap-6 xl:grid-cols-2">
        <section className="card"><h2 className="mb-4 font-bold text-navy">Enquiry pipeline</h2>
          <div className="grid grid-cols-4 gap-2 text-center">{STAGES.map((st, i) => (
            <a key={st} href={`/admin/enquiries?status=${st}`} className="rounded-xl bg-mist p-3 hover:ring-1 hover:ring-brand"><p className="text-2xl font-bold text-navy">{stageCounts[i]}</p><p className="text-xs text-slate-500">{STAGE_LABEL[st]}</p></a>))}</div></section>
        <section className="card"><h2 className="mb-4 font-bold text-navy">Sales by course</h2>
          {sales.length ? <ul className="space-y-3">{sales.map((c) => (
            <li key={c.id}><div className="mb-1 flex justify-between gap-3 text-sm"><span className="font-medium">{c.title}{c.published ? "" : " (unpublished)"}</span><span className="shrink-0 text-slate-500">{c.n} · {paise(c.amt)}</span></div>
              <div className="h-2 rounded-full bg-mist"><div className="h-2 rounded-full bg-brand" style={{ width: `${(c.n / maxN) * 100}%` }} /></div></li>))}</ul>
            : <p className="muted">No courses published yet.</p>}</section>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card overflow-x-auto p-0"><div className="flex items-center justify-between px-5 pt-5"><h2 className="font-bold text-navy">Latest enquiries</h2><a className="text-sm text-brand-600 underline" href="/admin/enquiries">All</a></div>
          <table className="table mt-2"><tbody>{recentEnq.map((e) => <tr key={e.id}><td><p className="font-medium">{e.name}</p><p className="muted">{e.phone}</p></td><td className="text-slate-600">{e.courses?.title ?? e.course_label ?? "-"}</td><td><Status s={e.status} /></td><td className="whitespace-nowrap text-slate-500">{when(e.created_at)}</td></tr>)}</tbody></table>
          {!recentEnq.length ? <p className="muted p-5">No enquiries yet.</p> : null}</section>
        <section className="card overflow-x-auto p-0"><div className="flex items-center justify-between px-5 pt-5"><h2 className="font-bold text-navy">Latest payments</h2><a className="text-sm text-brand-600 underline" href="/admin/payments">All</a></div>
          <table className="table mt-2"><tbody>{recentPay.map((p) => <tr key={p.id}><td><p className="font-medium">{p.profiles?.full_name || p.profiles?.email}</p><p className="muted">{p.courses?.title}</p></td><td>{paise(p.amount)}</td><td><Status s={p.status} /></td><td className="whitespace-nowrap text-slate-500">{when(p.created_at)}</td></tr>)}</tbody></table>
          {!recentPay.length ? <p className="muted p-5">No payments yet.</p> : null}</section>
      </div>
      <section id="health" className="card mt-6 scroll-mt-20"><h2 className="mb-3 font-bold text-navy">Website content health {issues.length ? <span className="pill ml-1 bg-amber-50 text-amber-800">{issues.length} to fix</span> : null}</h2>
        <HealthList issues={issues} limit={8} /></section>
    </>
  );
}
