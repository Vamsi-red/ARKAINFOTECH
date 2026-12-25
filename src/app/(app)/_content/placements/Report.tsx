import { createAdminClient } from "@/lib/supabase/admin";
import { allRows, monthLabel } from "@/lib/accounts";
import { todayIST } from "@/lib/enquiry-query";
import { studentPool } from "@/lib/placement-pool";
import { lpa, median } from "@/lib/placements";
import { Stat, Downloads } from "@/components/app/ui";
import Bars from "@/app/(app)/admin/reports/Bars";

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "-");
const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, x) => a + x, 0) / xs.length) : 0);

// Placement report (Placements → Reports and Admin → Reports): rate, packages, by course and company, and the last 12 months.
// Placed counts come from the placement records (placed applications add one; older ones are added by hand); packages from offers.
// The caller has checked the person may see it.
export default async function PlacementReport({ csv }: { csv: string }) {
  const db = createAdminClient(), today = todayIST();
  const [pool, records, { data: courses }, { data: companies }, { data: openings }, apps] = await Promise.all([
    studentPool(),
    allRows((a, b) => db.from("placements").select("id, student_id, course_id, company, offer_date, kind, application_id").order("id").range(a, b)),
    db.from("courses").select("id, title").order("sort_order"),
    db.from("companies").select("id, name"),
    db.from("openings").select("id, company_id, status"),
    allRows((a, b) => db.from("placement_applications").select("id, opening_id, student_id, status, offer_ctc, created_at").order("id").range(a, b)),
  ]);
  const placedApps = apps.filter((a) => a.status === "placed"), packages = placedApps.map((a) => a.offer_ctc ?? 0).filter(Boolean);
  const looking = pool.filter((s) => ["eligible", "applied", "interviewing", "offered"].includes(s.standing)).length, placed = pool.filter((s) => s.standing === "placed").length;

  // each placement counts once, under the course on its record; rate = placed ÷ students who completed the course
  const byCourse = (courses ?? []).map((c) => {
    const rs = records.filter((r) => r.course_id === c.id), pk = rs.map((r) => placedApps.find((a) => a.id === r.application_id)?.offer_ctc ?? 0).filter(Boolean);
    return { c, enrolled: pool.filter((s) => s.courses.includes(c.id)).length, completed: pool.filter((s) => s.done.includes(c.id)).length, placed: rs.length, avg: avg(pk), top: Math.max(0, ...pk) };
  }).filter((r) => r.enrolled || r.placed);
  const byCompany = (companies ?? []).map((co) => {
    const os = (openings ?? []).filter((o) => o.company_id === co.id), as = apps.filter((a) => os.some((o) => o.id === a.opening_id)), pl = as.filter((a) => a.status === "placed");
    return { co, openings: os.length, open: os.filter((o) => o.status === "open").length, applied: as.length, placed: pl.length, avg: avg(pl.map((a) => a.offer_ctc ?? 0).filter(Boolean)) };
  }).filter((r) => r.openings).sort((a, b) => b.placed - a.placed || b.applied - a.applied);
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(`${today.slice(0, 7)}-15T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 11 + i); return d.toISOString().slice(0, 7); });
  const trend = months.map((m) => ({ label: monthLabel(m), value: records.filter((r) => r.offer_date?.startsWith(m)).length, applied: apps.filter((a) => a.created_at.startsWith(m)).length }))
    .map((r) => ({ ...r, text: String(r.value), sub: `${r.applied} application${r.applied === 1 ? "" : "s"}` }));
  return (
    <>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Placement rate" value={pct(placed, placed + looking)} hint={`${placed} placed of ${placed + looking} eligible students`} />
        <Stat label="Average package" value={packages.length ? lpa(avg(packages)) : "-"} hint={packages.length ? `median ${lpa(median(packages))} · ${packages.length} offers with a package` : "Record packages on placed applications"} />
        <Stat label="Highest package" value={packages.length ? lpa(Math.max(...packages)) : "-"} />
        <Stat label="Placement records" value={records.length} hint={`${records.filter((r) => r.kind === "internship").length} internships · ${new Set(records.map((r) => r.company.trim().toLowerCase())).size} companies`} />
      </div>
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <section className="card"><h2 className="mb-3 font-bold text-navy">Placed by month</h2><Bars rows={trend} /></section>
        <section className="card overflow-x-auto"><h2 className="font-bold text-navy">By course</h2>
          <table className="table mt-2"><thead><tr><th>Course</th><th>Enrolled</th><th>Completed</th><th>Placed</th><th>Rate</th><th>Average · best</th></tr></thead>
            <tbody>{byCourse.map((r) => <tr key={r.c.id}><td className="font-semibold">{r.c.title}</td><td>{r.enrolled}</td><td>{r.completed}</td><td>{r.placed}</td>
              <td>{pct(r.placed, r.completed)}</td><td className="text-sm">{r.avg ? `${lpa(r.avg)} · ${lpa(r.top)}` : "-"}</td></tr>)}</tbody></table>
          {!byCourse.length ? <p className="muted text-sm">No students enrolled yet.</p> : null}
          <p className="muted mt-2 text-xs">Each placement counts under the course on its record. Rate: placed ÷ completed the course.</p></section>
      </div>
      <section className="card mb-6 overflow-x-auto"><h2 className="font-bold text-navy">By company</h2>
        <table className="table mt-2"><thead><tr><th>Company</th><th>Openings</th><th>Applications</th><th>Placed</th><th>Average package</th></tr></thead>
          <tbody>{byCompany.map((r) => <tr key={r.co.id}><td className="font-semibold">{r.co.name}</td><td>{r.openings}{r.open ? <span className="muted text-xs"> · {r.open} open</span> : null}</td><td>{r.applied}</td><td>{r.placed}</td><td>{r.avg ? lpa(r.avg) : "-"}</td></tr>)}</tbody></table>
        {!byCompany.length ? <p className="muted text-sm">No openings yet.</p> : null}</section>
      <p className="text-sm"><Downloads href={csv} label="Download every student (CSV)" /> <span className="muted text-xs">Name, contact, courses, standing, applications, offers, best package and where they were placed.</span></p>
    </>
  );
}
