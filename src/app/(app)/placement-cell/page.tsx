import type { Metadata } from "next";
import Link from "next/link";
import { requirePlacement } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { addDays, niceDay } from "@/lib/hr";
import { meetingWhen } from "@/lib/work";
import { fyOf, fyLabel } from "@/lib/accounts";
import { studentPool } from "@/lib/placement-pool";
import { MODES, STANDING } from "@/lib/placements";
import { PageTitle, Stat, Status } from "@/components/app/ui";

export const metadata: Metadata = { title: "Placements" };
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "-");

// Placements dashboard: who's eligible and placed, open openings, interviews coming up and new applications to look at.
export default async function PlacementHome() {
  await requirePlacement();
  const sb = await createClient(), today = todayIST(), fy = fyOf(today);
  const [pool, { data: openings }, { count: companies }, { data: interviews }, { count: placedFy }, { count: noResult }] = await Promise.all([
    studentPool(),
    sb.from("openings").select("id, title, positions, apply_by, status, companies(name)").eq("status", "open").order("apply_by", { ascending: true, nullsFirst: false }),
    sb.from("companies").select("id", { count: "exact", head: true }),
    sb.from("placement_interviews").select("id, round, at, mode, result, placement_applications(student_id, opening_id, openings(title, companies(name)))")
      .gte("at", `${today}T00:00:00+05:30`).lt("at", `${addDays(today, 8)}T00:00:00+05:30`).order("at"),
    sb.from("placements").select("id", { count: "exact", head: true }).gte("offer_date", `${fy}-04-01`),
    sb.from("placement_interviews").select("id", { count: "exact", head: true }).eq("result", "pending").lt("at", new Date().toISOString()),
  ]);
  const by = (k: keyof typeof STANDING) => pool.filter((s) => s.standing === k).length;
  const placed = by("placed"), looking = by("eligible") + by("applied") + by("interviewing") + by("offered");
  const name = (id: string) => { const s = pool.find((x) => x.id === id); return s ? s.full_name || s.email || "Student" : "Student"; };
  const fresh = pool.flatMap((s) => s.apps.filter((a) => a.status === "applied").map((a) => ({ ...a, who: s.full_name || s.email || "Student" })));
  const open = openings ?? [], closing = open.filter((o) => o.apply_by && o.apply_by >= today && o.apply_by <= addDays(today, 7));
  const title = (id: string) => open.find((o) => o.id === id);
  const offers = pool.reduce((n, s) => n + s.apps.filter((a) => a.status === "offered").length, 0);
  const lapsed = open.filter((o) => o.apply_by && o.apply_by < today);
  const one = (ids: string[]) => (new Set(ids).size === 1 ? `/placement-cell/openings/${ids[0]}#applicants` : "/placement-cell/openings");
  // what the Placements team has to act on, most urgent first; only the ones with something waiting show
  const todo: [number, string, string, string][] = [
    [fresh.length, "new application to review", "new applications to review", one(fresh.map((a) => a.opening_id))],
    [noResult ?? 0, "interview waiting for its result", "interviews waiting for their result", "/placement-cell/openings"],
    [offers, "offer to follow up (joined or not)", "offers to follow up (joined or not)", "/placement-cell/students?s=offered"],
    [lapsed.length, "opening past its apply-by date", "openings past their apply-by date", lapsed.length === 1 ? `/placement-cell/openings/${lapsed[0].id}` : "/placement-cell/openings"],
  ];
  const due = todo.filter(([n]) => n > 0);
  return (
    <>
      <PageTitle title="Placements" sub={`${niceDay(today)} · students ready for placement, openings, interviews and offers`} />
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-bold text-navy">Needs you</h2>
          {due.length ? <ul className="mt-2 divide-y divide-line">{due.map(([n, one, many, href]) => (
            <li key={one}><Link href={href} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-brand-600">
              <span><b className="text-navy">{n}</b> {n === 1 ? one : many}</span><span className="text-brand-600">Open</span></Link></li>))}</ul>
            : <p className="muted mt-2 text-sm">Nothing waiting for you. All clear.</p>}
        </section>
        <section className="card">
          <h2 className="font-bold text-navy">Interviews in the next 7 days ({interviews?.length ?? 0})</h2>
          {interviews?.length ? <ul className="mt-2 divide-y divide-line text-sm">{interviews.map((i) => { const a = i.placement_applications; return (
            <li key={i.id} className="py-2"><p><b>{meetingWhen(i.at)}</b> · {a ? name(a.student_id) : "-"}</p>
              <p className="text-slate-600">{i.round} · {a?.openings?.title} at {a?.openings?.companies?.name} · {MODES[i.mode as keyof typeof MODES]} {a ? <Link className="text-brand-600 underline" href={`/placement-cell/openings/${a.opening_id}#applicants`}>Open</Link> : null}</p></li>); })}</ul>
            : <p className="muted mt-1 text-sm">None scheduled. Schedule them from an opening&apos;s applicants.</p>}
        </section>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Eligible, not placed" value={<Link href="/placement-cell/students?s=looking" className="hover:underline">{looking}</Link>} hint={`${by("interviewing")} interviewing · ${by("offered")} with an offer`} />
        <Stat label="Placed" value={<Link href="/placement-cell/students?s=placed" className="hover:underline">{placed}</Link>} hint={`${placedFy ?? 0} in ${fyLabel(fy)} (all records)`} />
        <Stat label="Placement rate" value={pct(placed, placed + looking)} hint={`of ${placed + looking} eligible students`} />
        <Stat label="Open openings" value={<Link href="/placement-cell/openings" className="hover:underline">{open.length}</Link>} hint={`${open.reduce((a, o) => a + o.positions, 0)} positions · ${companies ?? 0} companies`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-bold text-navy">New applications ({fresh.length})</h2>
          {fresh.length ? <ul className="mt-2 divide-y divide-line text-sm">{fresh.slice(0, 15).map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><b>{a.who}</b> · {title(a.opening_id)?.title ?? "an opening"}{title(a.opening_id) ? ` at ${title(a.opening_id)?.companies?.name}` : ""}</span>
              <Link className="text-brand-600 underline" href={`/placement-cell/openings/${a.opening_id}#applicants`}>Review</Link></li>))}</ul>
            : <p className="muted mt-1 text-sm">Nothing new. Students apply from Career in their portal.</p>}
        </section>
        <section className="card">
          <h2 className="font-bold text-navy">Closing this week</h2>
          {closing.length ? <ul className="mt-2 space-y-1 text-sm">{closing.map((o) => <li key={o.id}><Link className="font-semibold hover:underline" href={`/placement-cell/openings/${o.id}`}>{o.title}</Link> at {o.companies?.name} · apply by {niceDay(o.apply_by!)}</li>)}</ul>
            : <p className="muted mt-1 text-sm">No openings closing in the next 7 days.</p>}
        </section>
        <section className="card">
          <h2 className="font-bold text-navy">Students by standing</h2>
          <ul className="mt-2 flex flex-wrap gap-2 text-sm">{(Object.keys(STANDING) as (keyof typeof STANDING)[]).map((k) => (
            <li key={k}><Link href={`/placement-cell/students?s=${k}`}><Status s={STANDING[k][1]} label={`${STANDING[k][0]} · ${by(k)}`} /></Link></li>))}</ul>
          <p className="muted mt-2 text-xs">Students become eligible when they complete a course. Mark someone eligible early (or not eligible) on their page; students can opt out from their portal.</p>
        </section>
      </div>
    </>
  );
}
