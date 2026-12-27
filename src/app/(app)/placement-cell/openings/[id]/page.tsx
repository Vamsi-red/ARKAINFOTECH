import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePlacement } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { niceDay } from "@/lib/hr";
import { meetingInput, meetingWhen } from "@/lib/work";
import { addApplicants, interviewResult, removeInterview, removeOpening, scheduleInterview, setApplication, shareProfiles } from "@/app/actions/placement-cell";
import { signId } from "@/lib/signed";
import { siteUrl } from "@/lib/email";
import { OpeningForm } from "@/app/(app)/_content/placements/Forms";
import { studentPool } from "@/lib/placement-pool";
import { APP_STATUS, canApply, forCourses, lpa, MODES, OPEN_APP, RESULTS, STANDING, type AppStatus } from "@/lib/placements";
import { Flash, PageTitle, Status, day } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";

export const metadata: Metadata = { title: "Opening" };

// One opening: its applicants with their resume, interview rounds and offers; shortlist more students; change the opening.
export default async function Opening({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requirePlacement();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sb = await createClient(), today = todayIST(), back = `/placement-cell/openings/${id}#applicants`;
  const [{ data: o }, { data: apps }, { data: companies }, { data: courses }, pool, { data: shares }] = await Promise.all([
    sb.from("openings").select("*, companies(id, name, contact_email)").eq("id", id).maybeSingle(),
    sb.from("placement_applications").select("*, placement_interviews(*)").eq("opening_id", id).order("created_at"),
    sb.from("companies").select("id, name").order("name"),
    sb.from("courses").select("id, title").order("sort_order"),
    studentPool(),
    sb.from("profile_shares").select("id, student_ids, sent_to, expires_on, created_at").eq("opening_id", id).order("created_at", { ascending: false }),
  ]);
  if (!o) notFound();
  const list = apps ?? [], ids = list.map((a) => a.student_id);
  // each applicant's latest resume, as a short-lived link (private files; read with the service key after the check above)
  const db = createAdminClient();
  const { data: docs } = ids.length ? await db.from("student_documents").select("student_id, file_path, created_at").eq("kind", "resume").in("student_id", ids).order("created_at", { ascending: false }) : { data: [] };
  const latest = ids.map((s) => docs?.find((d) => d.student_id === s)).filter((d): d is NonNullable<typeof d> => !!d);
  const signed = latest.length ? (await db.storage.from("student-files").createSignedUrls(latest.map((d) => d.file_path), 3600)).data ?? [] : [];
  const resume = (s: string) => signed.find((x) => x.path === latest.find((d) => d.student_id === s)?.file_path)?.signedUrl;
  const st = (s: string) => pool.find((x) => x.id === s);
  const course = (c: string) => courses?.find((x) => x.id === c)?.title;
  const more = pool.filter((s) => !ids.includes(s.id) && canApply(s.standing) && forCourses(o.courses, s.courses));
  const order = Object.keys(APP_STATUS) as AppStatus[];
  const sorted = [...list].sort((a, b) => order.indexOf(a.status as AppStatus) - order.indexOf(b.status as AppStatus));
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/placement-cell/openings" className="text-brand-600 underline">← Openings</Link></p>
      <PageTitle title={`${o.title} · ${o.companies?.name}`} sub={<>{[o.kind, o.location, o.package, `${o.positions} position${o.positions === 1 ? "" : "s"}`, o.apply_by ? `apply by ${niceDay(o.apply_by)}` : null].filter(Boolean).join(" · ")} · {o.courses.length ? `for ${o.courses.map(course).filter(Boolean).join(", ")}` : "any course"} <Status s={o.status === "open" ? "active" : "closed"} label={o.status} /> · <Link className="underline" href={`/placement-cell/companies/${o.company_id}`}>Company</Link></>} />
      <Flash ok={sp.ok} error={sp.error} />
      {o.requirements ? <p className="card mb-6 whitespace-pre-line text-sm">{o.requirements}</p> : null}

      <section id="applicants" className="card mb-6 scroll-mt-6">
        <h2 className="font-bold text-navy">Applicants ({list.length}) · {list.filter((a) => a.status === "placed").length} placed of {o.positions}</h2>
        {!list.length ? <p className="muted mt-1 text-sm">Nobody yet. Eligible students see this under Career in their portal, or shortlist them below.</p> : null}
        <div className="mt-2 divide-y divide-line">{sorted.map((a) => { const s = st(a.student_id), live = OPEN_APP.includes(a.status as AppStatus), url = resume(a.student_id); return (
          <div key={a.id} className="py-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><p className="font-semibold text-navy"><Link className="hover:underline" href={`/placement-cell/students/${a.student_id}`}>{s?.full_name || s?.email || "Student"}</Link> <Status s={APP_STATUS[a.status as AppStatus][1]} label={APP_STATUS[a.status as AppStatus][0]} /></p>
                <p className="muted text-xs">{[s?.qualification, s?.college, s?.graduation_year, s?.phone].filter(Boolean).join(" · ")} · {a.applied_by === a.student_id ? "applied" : "shortlisted"} {day(a.created_at)}
                  {url ? <> · <a className="font-semibold text-brand-600 underline" href={url} target="_blank" rel="noopener">Resume</a></> : " · no resume yet"}</p>
                {s?.skills ? <p className="text-xs text-slate-600">Skills: {s.skills}</p> : null}
                {a.offer_ctc || a.joining_date ? <p className="text-sm">Offer: {lpa(a.offer_ctc)}{a.offer_date ? ` · ${niceDay(a.offer_date)}` : ""}{a.joining_date ? ` · joins ${niceDay(a.joining_date)}` : ""}</p> : null}
                {a.note ? <p className="text-sm text-slate-600">“{a.note}”</p> : null}
              </div>
            </div>
            {a.placement_interviews.length ? <ul className="mt-2 space-y-2">{[...a.placement_interviews].sort((x, y) => x.at.localeCompare(y.at)).map((i) => (
              <li key={i.id} className="rounded-lg bg-mist/60 p-2 text-sm">
                <p><b>{i.round}</b> · {meetingWhen(i.at)} · {MODES[i.mode as keyof typeof MODES]}{i.place ? ` · ${i.place}` : ""} <Status s={RESULTS[i.result as keyof typeof RESULTS][1]} label={RESULTS[i.result as keyof typeof RESULTS][0]} /></p>
                {i.feedback ? <p className="text-slate-600">{i.feedback}</p> : null}
                <form action={interviewResult} className="mt-1 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={i.id} /><input type="hidden" name="back" value={back} />
                  <select className="input !h-9 w-40" name="result" defaultValue={i.result} aria-label="Result">{Object.entries(RESULTS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
                  <input className="input !h-9 min-w-48 flex-1" name="feedback" maxLength={1000} defaultValue={i.feedback ?? ""} placeholder="Feedback from the company" aria-label="Feedback" />
                  <button className="btn !h-9">Save</button>
                </form>
                <form action={removeInterview}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="back" value={back} /><Confirm message="Remove this interview?" className="text-xs text-red-600 underline">Remove</Confirm></form>
              </li>))}</ul> : null}
            <div className="mt-2 flex flex-wrap gap-4 text-sm">
              {live ? <details><summary className="cursor-pointer font-semibold text-brand-600">Schedule an interview</summary>
                <form action={scheduleInterview} className="mt-2 grid gap-2 sm:grid-cols-2">
                  <input type="hidden" name="application_id" value={a.id} />
                  <label className="block"><span className="label">Round</span><input className="input" name="round" maxLength={60} defaultValue={a.placement_interviews.length ? `Round ${a.placement_interviews.length + 1}` : "Technical round"} /></label>
                  <label className="block"><span className="label">When (IST)</span><input className="input" type="datetime-local" name="at" required min={`${today}T00:00`} defaultValue={meetingInput(new Date(Date.parse(`${today}T05:30:00Z`) + 864e5).toISOString())} /></label>
                  <label className="block"><span className="label">How</span><select className="input" name="mode" defaultValue="online">{Object.entries(MODES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                  <label className="block"><span className="label">Link or address</span><input className="input" name="place" maxLength={300} placeholder="Meeting link, or the office address" /></label>
                  <div><button className="btn">Schedule and tell the student</button></div>
                </form></details> : null}
              <details><summary className="cursor-pointer font-semibold text-brand-600">Update status or offer</summary>
                <form action={setApplication} className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  <input type="hidden" name="id" value={a.id} /><input type="hidden" name="back" value={back} />
                  <label className="block"><span className="label">Status</span><select className="input" name="status" defaultValue={a.status}>{order.map((k) => <option key={k} value={k}>{APP_STATUS[k][0]}</option>)}</select></label>
                  <label className="block"><span className="label">Yearly package (₹)</span><input className="input" type="number" min={0} step={1000} name="offer_ctc" defaultValue={a.offer_ctc != null ? a.offer_ctc / 100 : ""} placeholder="e.g. 450000" /></label>
                  <label className="block"><span className="label">Offer date</span><input className="input" type="date" name="offer_date" defaultValue={a.offer_date ?? ""} /></label>
                  <label className="block"><span className="label">Joining date</span><input className="input" type="date" name="joining_date" defaultValue={a.joining_date ?? ""} /></label>
                  <label className="block sm:col-span-2"><span className="label">Note</span><input className="input" name="note" maxLength={500} defaultValue={a.note ?? ""} /></label>
                  <p className="muted text-xs sm:col-span-2 lg:col-span-3">The student is told when the status changes. Placed needs the joining date and adds them to Placed students (private until they agree to be on the website).</p>
                  <div><button className="btn">Save</button></div>
                </form></details>
            </div>
          </div>); })}</div>
      </section>

      {list.some((a) => a.status !== "rejected" && a.status !== "withdrawn") || shares?.length ? <section id="send" className="card mb-6 scroll-mt-6">
        <h2 className="font-bold text-navy">Send profiles to {o.companies?.name}</h2>
        <p className="muted mt-1 text-sm">They get an email with a link to each student&apos;s details and resume, working for 30 days; replies come to you. The students are told.</p>
        {list.some((a) => a.status !== "rejected" && a.status !== "withdrawn") ? <form action={shareProfiles} className="mt-3 space-y-3">
          <input type="hidden" name="opening_id" value={o.id} />
          <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">{sorted.filter((a) => a.status !== "rejected" && a.status !== "withdrawn").map((a) => { const s = st(a.student_id); return (
            <label key={a.id} className="flex items-start gap-2 text-sm"><input type="checkbox" name="student_id" value={a.student_id} defaultChecked={a.status === "shortlisted"} className="mt-1" />
              <span>{s?.full_name || s?.email || "Student"} <span className="text-xs text-slate-500">{APP_STATUS[a.status as AppStatus][0]}{resume(a.student_id) ? "" : " · no resume yet"}</span></span></label>); })}</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="label">Company email</span><input className="input" name="to" required maxLength={300} defaultValue={o.companies?.contact_email ?? ""} placeholder="hr@company.com (up to 3, with commas)" /></label>
            <label className="block"><span className="label">Message (optional)</span><input className="input" name="message" maxLength={1000} placeholder="As discussed on the call, here are our students…" /></label>
          </div>
          <button className="btn">Send profiles</button>
        </form> : null}
        {shares?.length ? <ul className="mt-4 space-y-2 border-t border-line pt-3 text-sm">{shares.map((x) => (
          <li key={x.id}><p>{day(x.created_at)} · {x.student_ids.length} profile{x.student_ids.length === 1 ? "" : "s"} to {x.sent_to} · {x.expires_on < today ? "link expired" : `link works until ${niceDay(x.expires_on)}`}</p>
            {x.expires_on >= today ? <input className="input !h-8 mt-1 font-mono text-xs" readOnly aria-label="Link to the profiles" value={`${siteUrl()}/profiles/${signId("profiles", x.id)}`} /> : null}</li>))}</ul> : null}
      </section> : null}

      {o.status === "open" ? <section className="card mb-6">
        <h2 className="font-bold text-navy">Shortlist students ({more.length} eligible)</h2>
        {more.length ? <form action={addApplicants} className="mt-2 space-y-2">
          <input type="hidden" name="opening_id" value={o.id} />
          <div className="grid max-h-80 gap-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">{more.map((s) => (
            <label key={s.id} className="flex items-start gap-2 text-sm"><input type="checkbox" name="student_id" value={s.id} className="mt-1" /><span>{s.full_name || s.email} <Status s={STANDING[s.standing][1]} label={STANDING[s.standing][0]} />
              <span className="block text-xs text-slate-500">{s.done.map(course).filter(Boolean).join(", ") || s.courses.map(course).filter(Boolean).join(", ")}{s.skills ? ` · ${s.skills.slice(0, 60)}` : ""}</span></span></label>))}</div>
          <button className="btn">Shortlist and tell them</button>
        </form> : <p className="muted mt-1 text-sm">No other eligible students for this opening&apos;s courses.</p>}
      </section> : null}

      <details className="card mb-6"><summary className="cursor-pointer font-bold text-navy">Change the opening (or close it)</summary>
        <div className="mt-3"><OpeningForm o={o} companies={companies ?? []} courses={courses ?? []} /></div>
        {!list.length ? <form action={removeOpening} className="mt-3 border-t border-line pt-3"><input type="hidden" name="id" value={o.id} /><Confirm message="Remove this opening?" className="text-xs text-red-600 underline">Remove this opening</Confirm></form> : null}
      </details>
    </>
  );
}
