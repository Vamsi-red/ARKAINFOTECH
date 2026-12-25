import type { Metadata } from "next";
import Link from "next/link";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { niceDay } from "@/lib/hr";
import { meetingWhen } from "@/lib/work";
import { apply, cancelMock, requestMock, saveCareer, solveChallenge, withdraw } from "@/app/actions/placement-cell";
import { studentPool } from "@/lib/placement-pool";
import { APP_STATUS, canApply, forCourses, lpa, MOCK_STATUS, MODES, OPEN_APP, PREP_KINDS, RESULTS, STANDING, type AppStatus } from "@/lib/placements";
import { Flash, PageTitle, Status, day } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";

export const metadata: Metadata = { title: "Career" };

// Career: where I stand for placements, openings I can apply to, my applications with interview times and offers, my resume and skills.
export default async function Career({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { user } = await requireStudent("/portal/career");
  const sp = await searchParams, today = todayIST(), sb = await createClient();
  const [[me], { data: mine }, { data: resume }, { data: extra }, { data: prep }, { data: solved }, { data: mocks }] = await Promise.all([
    studentPool(user.id),
    sb.from("placement_applications").select("*, placement_interviews(*)").eq("student_id", user.id).order("created_at", { ascending: false }),
    sb.from("student_documents").select("id, created_at").eq("student_id", user.id).eq("kind", "resume").order("created_at", { ascending: false }).limit(1),
    sb.from("placement_students").select("skills, status").eq("student_id", user.id).maybeSingle(),
    sb.from("career_resources").select("id, kind, title, url, body").order("created_at", { ascending: false }), // RLS: for all students, or their courses
    sb.from("challenge_solves").select("resource_id, url").eq("student_id", user.id),
    sb.from("mock_interviews").select("id, topic, note, status, at, place, feedback, rating, created_at").eq("student_id", user.id).order("created_at", { ascending: false }),
  ]);
  const openMock = (mocks ?? []).find((m) => m.status === "requested" || m.status === "scheduled");
  // openings and company names: only the columns a student may see, read with the service key
  const db = createAdminClient();
  const appIds = (mine ?? []).map((a) => a.opening_id);
  const { data: openings } = await db.from("openings").select("id, title, kind, location, package, positions, requirements, apply_by, status, courses, companies(name, city, website)")
    .or(`status.eq.open${appIds.length ? `,id.in.(${appIds.join(",")})` : ""}`).order("apply_by", { ascending: true, nullsFirst: false });
  const s = me?.standing ?? "not_yet", ok = canApply(s);
  const forMe = (openings ?? []).filter((o) => o.status === "open" && (!o.apply_by || o.apply_by >= today) && forCourses(o.courses, me?.courses ?? []) && !appIds.includes(o.id));
  const job = (id: string) => openings?.find((o) => o.id === id);
  const upcoming = (mine ?? []).flatMap((a) => a.placement_interviews.filter((i) => i.result === "pending" && i.at >= new Date(`${today}T00:00:00+05:30`).toISOString()).map((i) => ({ ...i, job: job(a.opening_id) }))).sort((a, b) => a.at.localeCompare(b.at));
  const placed = (mine ?? []).find((a) => a.status === "placed");
  return (
    <>
      <PageTitle title="Career" sub="Placement openings for your courses, your applications and interviews, and what companies see about you." />
      <Flash ok={sp.ok} error={sp.error} />
      <section className="card mb-6">
        <p className="text-sm text-slate-500">Your placement status</p>
        <p className="mt-1 text-xl font-bold text-navy">{placed ? `Placed at ${job(placed.opening_id)?.companies?.name ?? "a company"} 🎉` : STANDING[s][0]}</p>
        <p className="muted mt-1 text-sm">{placed ? `${job(placed.opening_id)?.title}${placed.joining_date ? `, joining ${niceDay(placed.joining_date)}` : ""}. Congratulations from everyone at Arka!`
          : s === "not_yet" ? "You become eligible for placements when you complete your course. Keep your profile, resume and skills ready."
          : s === "not_eligible" ? "The Placements team has put your placements on hold. Ask them through Help & support if you have questions."
          : s === "opted_out" ? "You've opted out, so you won't get openings. Opt back in below whenever you're ready."
          : "You can apply to openings for your courses. The Placements team may also shortlist you directly."}</p>
      </section>

      {upcoming.length ? <section className="card mb-6"><h2 className="font-bold text-navy">Upcoming interviews</h2>
        <ul className="mt-2 divide-y divide-line text-sm">{upcoming.map((i) => (
          <li key={i.id} className="py-2"><p><b>{meetingWhen(i.at)}</b> (IST) · {i.round} · {i.job?.title} at {i.job?.companies?.name}</p>
            <p className="text-slate-600">{MODES[i.mode as keyof typeof MODES]}{i.place ? <> · {/^https?:\/\//.test(i.place) ? <a className="text-brand-600 underline" href={i.place} target="_blank" rel="noopener noreferrer">Join link</a> : i.place}</> : null}</p></li>))}</ul></section> : null}

      <section id="openings" className="card mb-6 scroll-mt-6">
        <h2 className="font-bold text-navy">Openings for you ({ok ? forMe.length : 0})</h2>
        {!ok ? <p className="muted mt-1 text-sm">{s === "placed" ? "You're placed, so new openings go to other students." : "Openings show here once you're eligible."}</p>
          : !forMe.length ? <p className="muted mt-1 text-sm">No open openings for your courses right now. We&apos;ll send you a bell and an email when one comes in.</p>
          : <div className="mt-2 divide-y divide-line">{forMe.map((o) => (
            <div key={o.id} className="py-3 text-sm">
              <p className="font-semibold text-navy">{o.title} · {o.companies?.name}</p>
              <p className="muted text-xs">{[o.kind === "internship" ? "Internship" : "Job", o.location ?? o.companies?.city, o.package, `${o.positions} position${o.positions === 1 ? "" : "s"}`, o.apply_by ? `apply by ${niceDay(o.apply_by)}` : null].filter(Boolean).join(" · ")}
                {o.companies?.website ? <> · <a className="underline" href={o.companies.website} target="_blank" rel="noopener noreferrer">company website</a></> : null}</p>
              {o.requirements ? <p className="mt-1 whitespace-pre-line text-slate-700">{o.requirements}</p> : null}
              <form action={apply} className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="opening_id" value={o.id} />
                <input className="input !h-9 min-w-56 flex-1" name="note" maxLength={500} placeholder="Anything to add (optional)" aria-label="Note for the Placements team" />
                <button className="btn !h-9">Apply</button>
              </form>
            </div>))}</div>}
        {ok && !resume?.length ? <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Add your resume before you apply: <Link className="font-semibold underline" href="/portal/profile#documents">Profile → Documents</Link>.</p> : null}
      </section>

      <section id="applications" className="card mb-6 scroll-mt-6">
        <h2 className="font-bold text-navy">My applications ({mine?.length ?? 0})</h2>
        {mine?.length ? <div className="mt-2 divide-y divide-line">{mine.map((a) => { const o = job(a.opening_id); return (
          <div key={a.id} className="py-3 text-sm">
            <p className="font-semibold text-navy">{o?.title} · {o?.companies?.name} <Status s={APP_STATUS[a.status as AppStatus][1]} label={APP_STATUS[a.status as AppStatus][0]} /></p>
            <p className="muted text-xs">Applied {day(a.created_at)}{a.offer_ctc ? ` · offer ${lpa(a.offer_ctc)}` : ""}{a.joining_date ? ` · joining ${niceDay(a.joining_date)}` : ""}</p>
            {a.placement_interviews.map((i) => <p key={i.id} className="text-xs">{i.round} · {meetingWhen(i.at)} · {MODES[i.mode as keyof typeof MODES]} · {RESULTS[i.result as keyof typeof RESULTS][0]}</p>)}
            {OPEN_APP.includes(a.status as AppStatus) ? <form action={withdraw} className="mt-1"><input type="hidden" name="id" value={a.id} /><Confirm message="Withdraw this application?" className="text-xs text-red-600 underline">Withdraw</Confirm></form> : null}
          </div>); })}</div> : <p className="muted mt-1 text-sm">You haven&apos;t applied to anything yet.</p>}
      </section>

      <section id="prep" className="card mb-6 scroll-mt-6">
        <h2 className="font-bold text-navy">Prepare</h2>
        <p className="muted text-sm">Resume tips, interview questions and coding challenges from the Placements team.</p>
        {prep?.length ? <div className="mt-3 grid gap-5 lg:grid-cols-3">{(Object.keys(PREP_KINDS) as (keyof typeof PREP_KINDS)[]).map((k) => { const list = prep.filter((r) => r.kind === k); return (
          <div key={k}><h3 className="label">{PREP_KINDS[k]}{k === "challenge" && list.length ? ` · ${list.filter((r) => solved?.some((x) => x.resource_id === r.id)).length}/${list.length} solved` : ""}</h3>
            {list.length ? <ul className="space-y-3 text-sm">{list.map((r) => { const done = solved?.find((x) => x.resource_id === r.id); return (
              <li key={r.id} className={`rounded-lg p-3 ring-1 ${done ? "bg-emerald-50/60 ring-emerald-200" : "ring-line"}`}>
                <p className="font-semibold text-navy">{done ? "✓ " : ""}{r.url ? <a className="underline" href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a> : r.title}</p>
                {r.body ? <p className="mt-1 whitespace-pre-line text-slate-600">{r.body}</p> : null}
                {k === "challenge" ? (done ? <form action={solveChallenge} className="mt-2 flex flex-wrap items-center gap-2 text-xs"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="undo" value="1" />
                    {done.url ? <a className="text-brand-600 underline" href={done.url} target="_blank" rel="noopener noreferrer">My solution</a> : null}<button className="text-slate-500 underline">Not solved after all</button></form>
                  : <form action={solveChallenge} className="mt-2 flex flex-wrap items-end gap-2"><input type="hidden" name="id" value={r.id} />
                    <input className="input !h-8 min-w-40 flex-1 text-xs" type="url" name="url" maxLength={500} placeholder="Link to your solution (optional)" aria-label={`Solution for ${r.title}`} />
                    <button className="btn-ghost !h-8 !py-0 text-xs">Mark solved</button></form>) : null}
              </li>); })}</ul> : <p className="muted text-sm">None yet.</p>}</div>); })}</div>
          : <p className="muted mt-2 text-sm">The Placements team will add resources and challenges here.</p>}
      </section>

      <section id="mock" className="card mb-6 scroll-mt-6">
        <h2 className="font-bold text-navy">Mock interviews</h2>
        <p className="muted text-sm">Practise with someone from our team before the real thing. You get feedback and a rating after.</p>
        {(mocks ?? []).length ? <ul className="mt-3 divide-y divide-line text-sm">{mocks!.map((m) => (
          <li key={m.id} className="py-3"><p><b className="text-navy">{m.topic}</b> <span className={`pill ${MOCK_STATUS[m.status][1]}`}>{MOCK_STATUS[m.status][0]}</span></p>
            {m.status === "requested" ? <p className="muted text-xs">Asked {day(m.created_at)}. The Placements team will pick a time and let you know.</p> : null}
            {m.at && m.status !== "cancelled" ? <p className="mt-1">{meetingWhen(m.at)} (IST){m.place ? <> · {/^https?:\/\//.test(m.place) ? <a className="text-brand-600 underline" href={m.place} target="_blank" rel="noopener noreferrer">Join link</a> : m.place}</> : null}</p> : null}
            {m.status === "done" ? <div className="mt-2 rounded-lg bg-mist p-3"><p className="font-semibold">Rating: {"★".repeat(m.rating ?? 0)}{"☆".repeat(5 - (m.rating ?? 0))} ({m.rating}/5)</p>{m.feedback ? <p className="mt-1 whitespace-pre-line text-slate-700">{m.feedback}</p> : null}</div> : null}
            {m.status === "requested" || m.status === "scheduled" ? <form action={cancelMock} className="mt-1"><input type="hidden" name="id" value={m.id} /><Confirm message="Cancel this mock interview?" className="text-xs text-red-600 underline">Cancel</Confirm></form> : null}
          </li>))}</ul> : null}
        {!openMock ? <form action={requestMock} className="mt-3 grid gap-2 border-t border-line pt-3 sm:grid-cols-2">
          <label className="block"><span className="label">What to practise</span><input className="input" name="topic" required minLength={3} maxLength={200} placeholder="e.g. DevOps fresher interview: Linux, Docker, CI/CD" /></label>
          <label className="block"><span className="label">Times that suit you (optional)</span><input className="input" name="note" maxLength={1000} placeholder="e.g. weekday evenings after 6, or Saturday morning" /></label>
          <div><button className="btn">Ask for a mock interview</button></div></form> : null}
      </section>

      <section id="profile" className="card mb-6 scroll-mt-6">
        <h2 className="font-bold text-navy">What companies see</h2>
        <p className="muted text-sm">Your name, phone, email, qualification and college (from <Link className="underline" href="/portal/profile">Profile</Link>), your courses, your resume and your skills.</p>
        <p className="mt-2 text-sm">Resume: {resume?.length ? `uploaded ${day(resume[0].created_at)}` : "not uploaded yet"} · <Link className="text-brand-600 underline" href="/portal/profile#documents">{resume?.length ? "Replace it" : "Upload it"}</Link></p>
        <form action={saveCareer} className="mt-3 grid gap-2">
          <label className="block"><span className="label">Skills</span><textarea className="input min-h-16" name="skills" maxLength={500} defaultValue={extra?.skills ?? ""} placeholder="e.g. Linux, AWS (EC2, S3, IAM), Docker, Kubernetes, Jenkins, Terraform, Python" /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="opt_out" defaultChecked={extra?.status === "opted_out"} /> I don&apos;t want placement openings for now (opt out)</label>
          <div><button className="btn">Save</button></div>
        </form>
      </section>
    </>
  );
}
