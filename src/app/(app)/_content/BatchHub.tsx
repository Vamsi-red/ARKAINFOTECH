import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireBatchArea, type BatchBase } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { batchProgress, batchTests } from "@/lib/progress";
import { lessonsOf } from "@/lib/lessons";
import { createAdminClient } from "@/lib/supabase/admin";
import Uploader from "@/components/app/Uploader";
import Tests from "./Tests";
import { completeEnrolments, undoCompletion } from "@/app/actions/completion";
import { addAssignment, addMaterial, addSessions, cancelClass, deleteAssignment, deleteBatchAnnouncement, deleteMaterial, deleteSession, postBatchAnnouncement, reviewSubmission, saveAttendance, saveGroupLink, startClass, updateSession, meetForClass } from "@/app/actions/teaching";
import { meetOn } from "@/lib/meet";
import { classMark, START_EARLY_MIN } from "@/lib/classes";
import { TICKET_STATUS } from "@/lib/support";
import { WORK_STATUS, classOn } from "@/lib/lms-core";
import { Flash, KindTag, PageTitle, paise } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import { firstName, waLink, waNumber } from "@/lib/templates";
import { requestReviews } from "@/app/actions/reviews";
import { allocateBatch } from "@/app/actions/admin";
import { signId } from "@/lib/signed";
import { siteUrl } from "@/lib/email";
import Flashcards, { Captions, PracticeProblems } from "./Flashcards";
import ClassChat from "@/components/app/ClassChat";
import { ownPlayer } from "@/lib/video";
import { dayLabel } from "@/lib/periods";
import { bunnyOn } from "@/lib/bunny";
import VideoUpload from "@/components/app/VideoUpload";

export const metadata: Metadata = { title: "Batch" };
const TABS = [["students", "Students & progress"], ["classes", "Classes & attendance"], ["materials", "Materials"], ["assignments", "Assignments"], ["tests", "Tests"], ["messages", "Questions & announcements"]] as const;
const ist = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...o });
const when = (d: string) => ist(d, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const nowIso = () => new Date().toISOString();

export async function BatchHub({ params, searchParams, base }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; tab?: string; open?: string }>; base: BatchBase }) {
  const { isAdmin } = await requireBatchArea(base);
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "students";
  const sb = await createClient();
  const { data: b } = await sb.from("batches").select("*, courses(id, title, fee), trainer:profiles!batches_trainer_id_fkey(full_name)").eq("id", id).maybeSingle();
  if (!b) notFound(); // RLS: trainers only get their own batches
  const { data: rows } = await sb.from("enrolments").select("id, student_id, status, created_at, completed_at, certificate_code, profiles(full_name, email, phone)").eq("batch_id", id).order("created_at");
  const active = (rows ?? []).filter((r) => r.status === "active");
  const [{ progress, minAttendance, held }, tests] = await Promise.all([batchProgress(sb, id, active.map((r) => r.student_id)), batchTests(sb, id, active.map((r) => r.student_id))]);
  const hidden = (name: string, v: string) => <input type="hidden" name={name} value={v} />;
  const bid = hidden("batch_id", id);
  const link = (t: string) => `${base}/batches/${id}?tab=${t}`;
  const now = nowIso();

  let body: React.ReactNode = null;
  if (tab === "students") {
    const ids = active.map((r) => r.student_id);
    const { data: pays } = isAdmin && ids.length ? await sb.from("payments").select("student_id, amount, list_amount").eq("course_id", b.course_id).eq("status", "paid").in("student_id", ids) : { data: [] };
    const mine = (sid: string) => (pays ?? []).filter((p) => p.student_id === sid);
    const due = (sid: string) => (b.courses?.fee ?? 0) * 100 - mine(sid).reduce((a, p) => a + p.amount + Math.max(0, (p.list_amount ?? p.amount) - p.amount), 0);
    const eligible = active.filter((r) => !r.completed_at && progress.get(r.student_id)?.eligible).length;
    const phones = active.map((r) => r.profiles?.phone).filter(Boolean).join(", ");
    const { data: reviewed } = isAdmin && ids.length ? await sb.from("testimonials").select("student_id, rating").eq("course_id", b.course_id).in("student_id", ids) : { data: [] };
    // lessons watched (lib/lessons.ts keys), for each student. The lesson list is read with the service key: trainers can't
    // read course-wide videos, and this batch was already checked as theirs above.
    const [{ keys: lessonKeys }, { data: seen }] = await Promise.all([lessonsOf(createAdminClient(), b.course_id, id), ids.length ? sb.from("lessons_watched").select("student_id, lesson").eq("course_id", b.course_id).in("student_id", ids) : Promise.resolve({ data: [] })]);
    const watchedBy = (sid: string) => (seen ?? []).filter((w) => w.student_id === sid && lessonKeys.includes(w.lesson)).length;
    const reviewLink = (enrolmentId: string) => `${siteUrl()}/review/${signId("review", enrolmentId)}`;
    // Students of this course not in this batch yet (no batch, or another batch): admins can allocate them here.
    const { data: others } = isAdmin ? await sb.from("enrolments").select("id, batch_id, profiles(full_name, email, phone), batches(name)").eq("course_id", b.course_id).eq("status", "active").or(`batch_id.is.null,batch_id.neq.${id}`).order("created_at", { ascending: false }).limit(200) : { data: [] };
    body = (
      <>
        <section className="card mb-6 overflow-x-auto p-0">
          <table className="table"><thead><tr><th>Student</th><th>Attendance</th><th>Assignments</th><th>Tests</th>{lessonKeys.length ? <th>Lessons</th> : null}<th>Progress</th>{isAdmin ? <th>Fees</th> : null}<th>Status</th>{isAdmin ? <th></th> : null}</tr></thead>
            <tbody>{(rows ?? []).map((r) => {
              const p = progress.get(r.student_id);
              return (
                <tr key={r.id} className={r.status !== "active" ? "opacity-50" : undefined}>
                  <td>{isAdmin ? <a className="font-semibold text-navy hover:underline" href={`/admin/students/${r.student_id}`}>{r.profiles?.full_name || r.profiles?.email}</a> : <b className="text-navy">{r.profiles?.full_name || r.profiles?.email}</b>}
                    <p className="muted text-xs">{r.profiles?.phone ? <a className="underline" href={`https://wa.me/${waNumber(r.profiles.phone)}`} target="_blank" rel="noopener">{r.profiles.phone}</a> : r.profiles?.email}</p></td>
                  <td className="whitespace-nowrap">{p?.taken ? <>{p.attendance}% <span className="muted text-xs">({p.attended}/{p.taken})</span></> : "-"}{p?.missedTwo ? <p className="pill mt-1 bg-red-50 text-xs text-red-700">Missed last 2</p> : null}</td>
                  <td>{p?.total ? `${p.approved}/${p.total} approved` : "-"}{p && p.submitted > p.approved ? <p className="muted text-xs">{p.submitted - p.approved} waiting</p> : null}</td>
                  <td className="whitespace-nowrap">{(() => { const x = tests.get(r.student_id); return x?.taken ? <>avg {x.avg}% <span className="muted text-xs">({x.passed}/{x.total} passed)</span></> : x?.total ? <span className="muted text-xs">0/{x.total} taken</span> : "-"; })()}</td>
                  {lessonKeys.length ? <td className="whitespace-nowrap">{watchedBy(r.student_id)}/{lessonKeys.length} <span className="muted text-xs">watched</span></td> : null}
                  <td className="min-w-28"><div className="h-2 rounded-full bg-mist"><div className="h-2 rounded-full bg-brand" style={{ width: `${p?.completion ?? 0}%` }} /></div><span className="text-xs text-slate-500">{p?.completion ?? 0}%</span></td>
                  {isAdmin ? <td className="whitespace-nowrap">{due(r.student_id) > 0 ? <span className="text-xs font-semibold text-amber-700">{paise(due(r.student_id))} due</span> : <span className="text-xs text-emerald-700">Paid</span>}</td> : null}
                  <td>{r.status === "active" ? (() => {
                    const rv = (reviewed ?? []).find((x) => x.student_id === r.student_id);
                    return rv ? <p className="mb-1 text-xs text-amber-600">Reviewed {rv.rating ? `${rv.rating}/5` : ""}</p>
                      : r.profiles?.phone ? <a className="mb-1 block text-xs text-brand-600 underline" target="_blank" rel="noopener" href={waLink(r.profiles.phone, `Hi ${firstName(r.profiles.full_name)}, could you take 2 minutes to review your ${b.courses?.title} course? It really helps the next student: ${reviewLink(r.id)}`)}>Ask for a review</a> : null;
                  })() : null}{r.status !== "active" ? "Access removed" : r.completed_at ? <a className="pill bg-emerald-50 text-emerald-700" href={`/certificate/${r.certificate_code}`} target="_blank" rel="noopener">Certificate ✓</a>
                    : p?.eligible ? <span className="pill bg-amber-50 text-amber-800">Eligible</span> : <span className="pill bg-mist text-navy">Learning</span>}</td>
                  {isAdmin ? <td className="whitespace-nowrap">{r.status === "active" ? r.completed_at ? (
                    <form action={undoCompletion}><input type="hidden" name="id" value={r.id} />{bid}<Confirm message="Undo completion? Their certificate link will stop verifying." className="text-sm underline">Undo</Confirm></form>
                  ) : (
                    <form action={completeEnrolments}><input type="hidden" name="id" value={r.id} />{bid}<button className="text-sm font-semibold text-brand-600 underline">Issue certificate</button></form>
                  ) : null}</td> : null}
                </tr>);
            })}</tbody></table>
          {!rows?.length ? <p className="muted p-5">No students in this batch yet. Pick this batch when you enrol a student or record their payment.</p> : null}
        </section>
        {isAdmin && others?.length ? (
          <form action={allocateBatch} className="card mb-6 text-sm">{bid}<input type="hidden" name="back" value={link("students")} />
            <h2 className="font-bold text-navy">Allocate students to this batch</h2>
            <p className="muted mb-3">{b.courses?.title} students who are not in this batch. Students without a batch are listed first.</p>
            <ul className="mb-3 grid max-h-72 gap-1 overflow-y-auto sm:grid-cols-2">{[...others].sort((x, y) => Number(!!x.batch_id) - Number(!!y.batch_id)).map((e) => (
              <li key={e.id}><label className="flex items-center gap-2"><input type="checkbox" name="enrolment_id" value={e.id} />
                <span><b className="text-navy">{e.profiles?.full_name || e.profiles?.email}</b> <span className="muted">{e.batches ? `· now in ${e.batches.name}` : "· no batch"}</span></span></label></li>))}</ul>
            <button className="btn">Allocate to {b.name}</button>
          </form>
        ) : null}
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="card text-sm"><h2 className="mb-2 font-bold text-navy">Certificates</h2>
            <p className="muted mb-3">Rule: at least <b>{minAttendance}%</b> attendance{held ? "" : " (no classes held yet)"} and every assignment approved. {b.ends_on ? <>Certificates are issued automatically the day after the batch ends ({dayLabel(b.ends_on)}).</> : "Set an end date on the batch to issue them automatically."}</p>
            {isAdmin ? <div className="flex flex-wrap gap-2">
              <form action={completeEnrolments}>{bid}<input type="hidden" name="mode" value="eligible" /><button className="btn" disabled={!eligible}>Issue to {eligible} eligible</button></form>
              <form action={completeEnrolments}>{bid}<input type="hidden" name="mode" value="all" /><Confirm message="Issue certificates to everyone still learning, even if they don't meet the rule?" className="btn-ghost">Issue to everyone</Confirm></form>
            </div> : <p className="muted">The admin issues certificates.</p>}
          </section>
          <section className="card text-sm lg:col-span-2"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold text-navy">Reviews</h2>
            <p className="muted">Each student gets a personal link; their review arrives unpublished with a “Verified student” badge for you to approve{isAdmin ? <> in <a className="underline" href="/admin/testimonials">Testimonials</a></> : null}. Certificate emails include the link automatically.</p></div>
            <form action={requestReviews}>{bid}<button className="btn-ghost">Email review requests</button></form></div></section>
          <form action={saveGroupLink} className="card space-y-2 text-sm">{bid}
            <h2 className="font-bold text-navy">Batch WhatsApp group</h2>
            <input className="input" name="group_url" type="url" defaultValue={b.group_url ?? ""} placeholder="https://chat.whatsapp.com/…" aria-label="Group link" />
            <p className="muted">Students in this batch see a “Join the batch group” button.</p>
            <button className="btn">Save link</button>
            {phones ? <><p className="label mt-3">All phone numbers</p><textarea className="input min-h-14 font-mono text-xs" readOnly value={phones} aria-label="Phone numbers" /></> : null}
          </form>
        </div>
      </>
    );
  }

  if (tab === "classes") {
    const { data: sessions } = await sb.from("class_sessions").select("*").eq("batch_id", id).order("starts_at");
    const pastIds = (sessions ?? []).filter((s) => s.starts_at <= now).map((s) => s.id);
    const allIds = (sessions ?? []).map((s) => s.id);
    const [{ data: att }, { data: said }, { data: fb }, { data: away }] = allIds.length ? await Promise.all([
      pastIds.length ? sb.from("attendance").select("session_id, student_id, present").in("session_id", pastIds) : Promise.resolve({ data: [] }),
      pastIds.length ? sb.from("class_messages").select("session_id").in("session_id", pastIds) : Promise.resolve({ data: [] }),
      pastIds.length ? sb.from("class_feedback").select("session_id, rating, comment, created_at").in("session_id", pastIds) : Promise.resolve({ data: [] }),
      sb.from("class_absences").select("session_id, student_id, reason").in("session_id", allIds),
    ]) : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];
    const upcoming = (sessions ?? []).filter((s) => s.starts_at > now), past = (sessions ?? []).filter((s) => s.starts_at <= now).reverse();
    const who = (id: string) => { const r = active.find((x) => x.student_id === id); return r?.profiles?.full_name || r?.profiles?.email || "A student"; };
    const chatted = new Set((said ?? []).map((m) => m.session_id));
    const soon = new Date(Date.parse(now) + START_EARLY_MIN * 60000).toISOString(), autoMeet = meetOn();
    const Row = ({ s, isPast }: { s: NonNullable<typeof sessions>[number]; isPast: boolean }) => {
      const marks = (att ?? []).filter((a) => a.session_id === s.id);
      const notes = (away ?? []).filter((a) => a.session_id === s.id), rates = (fb ?? []).filter((f) => f.session_id === s.id);
      const avg = rates.length ? Math.round((rates.reduce((n, f) => n + f.rating, 0) / rates.length) * 10) / 10 : null;
      const taken = marks.length > 0, here = marks.filter((a) => a.present).length;
      const { mark, late } = classMark(s, taken, now), off = !!s.cancelled_at;
      const live = !off && !s.started_at && mark === "upcoming" && s.starts_at <= soon; // Start class shows from 30 minutes before until it ends
      return (
        <li className="py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><p className="font-semibold text-navy">{when(s.starts_at)} · {s.minutes} min</p><p className="text-sm text-slate-500">{s.title || "Class"}</p></div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {off ? <span className="pill bg-slate-100 text-slate-600">Cancelled{s.cancel_reason ? `: ${s.cancel_reason}` : ""}</span> : null}
              {live ? <form action={startClass}>{bid}<input type="hidden" name="id" value={s.id} /><button className="btn !py-1.5">Start class{s.meet_url ? " and open the link" : ""}</button></form>
                : s.meet_url && !isPast && !off ? <a className="btn-ghost !py-1.5" href={s.meet_url} target="_blank" rel="noopener">Join link</a> : null}
              {autoMeet && !s.meet_url && !off && mark === "upcoming" ? <form action={meetForClass}>{bid}<input type="hidden" name="id" value={s.id} /><button className="btn-ghost !py-1.5">Make a Meet link</button></form> : null}
              {s.started_at ? <span className={`pill ${mark === "late" ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>Started {ist(s.started_at, { hour: "numeric", minute: "2-digit" })}{mark === "late" ? ` · ${late} min late` : ""}</span>
                : mark === "missed" ? <span className="pill bg-red-50 text-red-700">Not started</span> : null}
              {s.recording_url ? <a className="underline" href={s.recording_url} target="_blank" rel="noopener">Recording</a> : null}
              {isPast && !off ? <span className={`pill ${taken ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{taken ? `${here}/${marks.length} present` : "Attendance not taken"}</span> : null}
              {avg !== null ? <span className={`pill ${avg >= 4 ? "bg-emerald-50 text-emerald-700" : avg >= 3 ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700"}`} title="Students' rating of this class">Rated {avg}/5 by {rates.length}</span> : null}
              {!isPast && !off && notes.length ? <span className="pill bg-amber-50 text-amber-800">{notes.length} can&apos;t make it</span> : null}
            </div>
          </div>
          {!isPast && !off && notes.length ? <ul className="mt-1.5 text-sm text-slate-600">{notes.map((a) => <li key={a.student_id}><b className="text-navy">{who(a.student_id)}</b> can&apos;t make it: {a.reason}</li>)}</ul> : null}
          {rates.some((f) => f.comment) ? <details className="mt-1.5 text-sm"><summary className="cursor-pointer text-slate-500">What students said ({rates.filter((f) => f.comment).length})</summary>
            <ul className="mt-1 space-y-1">{rates.filter((f) => f.comment).map((f, i) => <li key={i} className="rounded bg-mist px-3 py-1.5"><b className="text-navy">{f.rating}/5</b> · {f.comment}</li>)}</ul>
            <p className="muted mt-1 text-xs">Ratings are anonymous.</p></details> : null}
          {classOn(s, Date.parse(now)) ? <ClassChat id={s.id} live /> : isPast && chatted.has(s.id) ? <ClassChat id={s.id} live={false} /> : null}
          {isPast && !off && active.length ? (
            <details className="mt-2 rounded-lg bg-mist p-3" open={!taken && s.id === past[0]?.id}><summary className="cursor-pointer text-sm font-semibold text-navy">{taken ? "Edit attendance" : "Take attendance"}</summary>
              <form action={saveAttendance} className="mt-3">{bid}<input type="hidden" name="session_id" value={s.id} />
                <div className="grid gap-1.5 sm:grid-cols-2">{active.map((r) => {
                  const m = marks.find((a) => a.student_id === r.student_id), told = notes.find((a) => a.student_id === r.student_id);
                  return <label key={r.student_id} className="flex items-center gap-2 rounded bg-white px-3 py-2 text-sm"><input type="hidden" name="roster" value={r.student_id} /><input type="checkbox" name="present" value={r.student_id} defaultChecked={m ? m.present : !told} className="h-4 w-4" /><span>{r.profiles?.full_name || r.profiles?.email}{told ? <span className="block text-xs text-amber-800">Told us they can&apos;t make it: {told.reason}</span> : null}</span></label>;
                })}</div>
                <p className="muted mt-2 text-xs">Everyone starts ticked except students who told you they can&apos;t make it: untick whoever was absent.</p>
                <button className="btn mt-2">Save attendance</button>
              </form>
            </details>
          ) : null}
          <details className="mt-2 text-sm"><summary className="cursor-pointer text-slate-500">Edit links and notes</summary>
            <form action={updateSession} className="mt-2 grid gap-2 sm:grid-cols-2">{bid}<input type="hidden" name="id" value={s.id} />
              <input className="input" name="title" defaultValue={s.title} placeholder="Topic" aria-label="Topic" />
              <input className="input" name="meet_url" type="url" defaultValue={s.meet_url ?? ""} placeholder="Zoom / Meet link https://…" aria-label="Class link" />
              <input className="input" name="recording_url" type="url" defaultValue={s.recording_url ?? ""} placeholder="Recording link (YouTube unlisted / Drive) https://…" aria-label="Recording link" />
              <input className="input" name="notes" defaultValue={s.notes ?? ""} placeholder="Notes for students (optional)" aria-label="Notes" />
              <div className="flex items-center gap-3"><button className="btn">Save</button></div>
            </form>
            {!off && !s.started_at && mark === "upcoming" ? <form action={cancelClass} className="mt-3 flex flex-wrap items-center gap-2">{bid}<input type="hidden" name="id" value={s.id} />
              <input className="input !w-64 !py-1.5" name="reason" required maxLength={300} placeholder="Why (students see this)" aria-label="Reason for cancelling" />
              <Confirm message="Cancel this class? Every student in the batch gets a bell and an email." className="text-sm font-semibold text-red-600 underline">Cancel class</Confirm></form> : null}
            <form action={deleteSession} className="mt-1">{bid}<input type="hidden" name="id" value={s.id} /><Confirm message="Delete this class (and its attendance)?" className="text-xs text-red-600 underline">Delete class</Confirm></form>
          </details>
        </li>
      );
    };
    body = (
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <section className="card"><h2 className="font-bold text-navy">Upcoming classes</h2>
            {upcoming.length ? <ul className="divide-y divide-line">{upcoming.map((s) => <Row key={s.id} s={s} isPast={false} />)}</ul> : <p className="muted mt-2">No upcoming classes. Add them on the right.</p>}</section>
          <section className="card"><h2 className="font-bold text-navy">Past classes</h2>
            {past.length ? <ul className="divide-y divide-line">{past.map((s) => <Row key={s.id} s={s} isPast />)}</ul> : <p className="muted mt-2">None yet.</p>}</section>
        </div>
        <form action={addSessions} className="card h-fit space-y-3">{bid}
          <h2 className="font-bold text-navy">Add classes</h2>
          <div className="grid grid-cols-2 gap-2">
            <label className="block"><span className="label">Date</span><input className="input" type="date" name="date" required defaultValue={b.starts_on} /></label>
            <label className="block"><span className="label">Start (IST)</span><input className="input" type="time" name="time" required defaultValue="19:00" /></label>
            <label className="block"><span className="label">Length (min)</span><input className="input" type="number" name="minutes" min={15} max={480} defaultValue={90} /></label>
            <label className="block"><span className="label">Repeat weekly</span><select className="input" name="repeat" defaultValue="1">{[1, 2, 4, 6, 8, 10, 12, 16, 20, 24].map((n) => <option key={n} value={n}>{n === 1 ? "Just once" : `${n} weeks`}</option>)}</select></label>
          </div>
          <label className="block"><span className="label">Topic (optional)</span><input className="input" name="title" placeholder="e.g. Docker basics" /></label>
          <label className="block"><span className="label">Zoom / Google Meet link (optional)</span><input className="input" type="url" name="meet_url" placeholder="https://meet.google.com/…" /></label>
          {autoMeet ? <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="auto_meet" defaultChecked className="mt-0.5" /> No link? Make a Google Meet link for each class</label> : null}
          <p className="muted text-xs">Repeating adds the same weekday and time each week, numbering the topic (Class 1, 2…). For two days a week, add each day separately.</p>
          <button className="btn">Add</button>
        </form>
      </div>
    );
  }

  if (tab === "materials") {
    const [{ data: mats }, { data: mods }, { data: classes }] = await Promise.all([
      sb.from("course_resources").select("*").eq("batch_id", id).order("created_at", { ascending: false }),
      createAdminClient().from("course_resources").select("module").eq("course_id", b.course_id).not("module", "is", null),
      sb.from("class_sessions").select("id, starts_at, title").eq("batch_id", id).is("cancelled_at", null).order("starts_at", { ascending: false }).limit(100),
    ]);
    const own = (mats ?? []).filter((m) => m.kind === "video" && ownPlayer(m)).map((m) => m.id);
    const paths = (mats ?? []).flatMap((m) => (m.file_path ? [m.file_path] : []));
    const signed = paths.length ? (await createAdminClient().storage.from("course-files").createSignedUrls(paths, 3600)).data ?? [] : [];
    const subs = new Set(own.length ? ((await sb.from("lesson_captions").select("resource_id").in("resource_id", own)).data ?? []).map((c) => c.resource_id) : []);
    const classLabel = (c: { starts_at: string; title: string | null }) => `${new Date(c.starts_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })} · ${c.title || "Class"}`;
    body = (
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <section className="card"><h2 className="mb-2 font-bold text-navy">This batch&apos;s materials</h2>
          <p className="muted mb-3 text-sm">Only students in this batch see these (recordings, datasets, slides). Course-wide materials are on the course page{isAdmin ? <> (<a className="underline" href={`/admin/courses/${b.course_id}#resources`}>edit</a>)</> : null}.</p>
          {mats?.length ? <ul className="divide-y divide-line">{mats.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 py-2.5 text-sm"><div><p className="font-semibold"><KindTag kind={m.kind} />{m.title}{m.session_id ? <span className="font-normal text-slate-500"> · for {(() => { const c = classes?.find((x) => x.id === m.session_id); return c ? classLabel(c) : "a class"; })()}</span> : null}</p>{m.bunny_id ? <p className="muted text-xs">Uploaded video</p> : m.url ? <a className="break-all text-xs text-brand-600 underline" href={m.url} target="_blank" rel="noopener">{m.url}</a> : m.file_path ? <a className="break-all text-xs text-brand-600 underline" href={signed.find((f) => f.path === m.file_path)?.signedUrl ?? undefined} target="_blank" rel="noopener">{m.file_path.split("/").at(-1)!.replace(/^\d+-/, "")}</a> : <p className="muted text-xs">{m.body?.slice(0, 120)}</p>}
              {own.includes(m.id) ? <Captions id={m.id} on={subs.has(m.id)} back={`${base}/batches/${id}?tab=materials`} /> : null}</div>
              <form action={deleteMaterial}>{bid}<input type="hidden" name="id" value={m.id} /><Confirm message="Remove this material?" className="text-xs text-red-600 underline">Remove</Confirm></form></li>
          ))}</ul> : <p className="muted">Nothing yet.</p>}
        </section>
        <form action={addMaterial} className="card h-fit space-y-3">{bid}
          <h2 className="font-bold text-navy">Add material</h2>
          <label className="block"><span className="label">Title</span><input className="input" name="title" required placeholder="e.g. Week 2 recording, Sales dataset" /></label>
          <Uploader bucket="course-files" folder={`${b.course_id}/batch-${id}`} name="file_path" accept="*/*" label="File from your computer (PDF, slides, dataset, up to 100 MB)" />
          {bunnyOn() ? <VideoUpload batch={id} label="Or a video from your computer (class recording, any size)" /> : null}
          <label className="block"><span className="label">Or a link</span><input className="input" type="url" name="url" placeholder="https://drive.google.com/… or YouTube (unlisted)" /></label>
          <label className="block"><span className="label">Or a note</span><textarea className="input min-h-20" name="body" placeholder="Text students should read" /></label>
          <label className="block"><span className="label">Key points (optional, for videos)</span><textarea className="input min-h-16" name="summary" maxLength={3000} placeholder="The main points, one per line. Shown under the video and in revision mode." /></label>
          <label className="block"><span className="label">Module (optional)</span><input className="input" name="module" list="modules" maxLength={120} placeholder="Groups videos in the lesson list" />
            <datalist id="modules">{[...new Set((mods ?? []).map((m) => m.module))].map((m) => <option key={m} value={m!} />)}</datalist></label>
          {classes?.length ? <label className="block"><span className="label">For a class (optional)</span><select className="input" name="session_id" defaultValue=""><option value="">Not for one class</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}</select><span className="muted mt-1 block text-xs">Shown with that class on the student&apos;s Live classes page.</span></label> : null}
          <button className="btn">Add</button>
        </form>
        <div className="xl:col-span-2"><Flashcards courseId={b.course_id} back={`${base}/batches/${id}?tab=materials#flashcards`} modules={[...new Set((mods ?? []).map((m) => m.module!))]} /></div>
        <div className="xl:col-span-2"><PracticeProblems courseId={b.course_id} back={`${base}/batches/${id}?tab=materials#practice`} everyone={false} /></div>
      </div>
    );
  }

  if (tab === "assignments") {
    const { data: tasks } = await sb.from("assignments").select("*").eq("batch_id", id).order("created_at");
    const { data: subs } = tasks?.length ? await sb.from("submissions").select("*").in("assignment_id", tasks.map((t) => t.id)) : { data: [] };
    const files = (subs ?? []).filter((x) => x.file_path).map((x) => x.file_path!);
    const fileLinks = files.length ? (await sb.storage.from("submission-files").createSignedUrls(files, 3600)).data ?? [] : [];
    body = (
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-4">{(tasks ?? []).map((t) => {
          const mine = (subs ?? []).filter((s) => s.assignment_id === t.id), waiting = mine.filter((s) => s.status === "submitted" || s.status === "reviewing").length;
          return (
            <details key={t.id} className="card" open={waiting > 0}>
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2"><span className="font-bold text-navy">{t.title}{t.kind === "project" ? <span className="pill ml-2 bg-blue-50 text-brand-600">Project</span> : null}</span>
                <span className="flex gap-2 text-xs">{t.due_on ? <span className="pill bg-mist text-slate-600">due {dayLabel(t.due_on)}</span> : null}<span className="pill bg-mist text-slate-600">{mine.length}/{active.length} submitted</span>{waiting ? <span className="pill bg-amber-50 text-amber-800">{waiting} to review</span> : null}</span></summary>
              {t.instructions ? <p className="mt-3 whitespace-pre-line text-sm text-slate-600">{t.instructions}</p> : null}
              <ul className="mt-3 divide-y divide-line">{active.map((r) => {
                const s = mine.find((x) => x.student_id === r.student_id);
                return (
                  <li key={r.student_id} className="py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2"><b>{r.profiles?.full_name || r.profiles?.email}</b>
                      {s ? <span className={`pill ${WORK_STATUS[s.status]?.cls}`}>{WORK_STATUS[s.status]?.label}</span> : <span className="pill bg-mist text-slate-500">Not started</span>}</div>
                    {s ? <>
                      {s.url ? <a className="mt-1 block break-all text-brand-600 underline" href={s.url} target="_blank" rel="noopener">{s.url}</a> : null}
                      {s.file_path ? <a className="mt-1 block text-brand-600 underline" href={fileLinks.find((f) => f.path === s.file_path)?.signedUrl ?? undefined} target="_blank" rel="noopener">{s.file_path.split("/").at(-1)!.replace(/^\d+-/, "")}</a> : null}
                      {s.note ? <p className="muted">“{s.note}”</p> : null}
                      <form action={reviewSubmission} className="mt-2 grid gap-2 sm:grid-cols-[1fr_6rem_auto_auto_auto]">{bid}<input type="hidden" name="id" value={s.id} />
                        <input className="input !h-9" name="feedback" defaultValue={s.feedback ?? ""} placeholder="Feedback for the student" aria-label="Feedback" />
                        <input className="input !h-9" name="grade" defaultValue={s.grade ?? ""} placeholder="Marks, e.g. 8/10" aria-label="Marks or grade" maxLength={20} />
                        <button name="status" value="approved" className="btn !py-1.5">Approve</button>
                        <button name="status" value="changes" className="btn-ghost !py-1.5">Needs improvement</button>
                        {s.status === "submitted" ? <button name="status" value="reviewing" className="text-xs underline">Under review</button> : null}
                      </form></> : null}
                  </li>);
              })}</ul>
              <form action={deleteAssignment} className="mt-2">{bid}<input type="hidden" name="id" value={t.id} /><Confirm message={`Delete “${t.title}” and all its submissions?`} className="text-xs text-red-600 underline">Delete assignment</Confirm></form>
            </details>
          );
        })}{!tasks?.length ? <p className="muted card">No assignments yet. Students submit a link (e.g. GitHub) or a file, and you approve it or say what to improve.</p> : null}</div>
        <form action={addAssignment} className="card h-fit space-y-3">{bid}
          <h2 className="font-bold text-navy">New assignment or project</h2>
          <label className="block"><span className="label">Type</span><select className="input" name="kind"><option value="assignment">Assignment</option><option value="project">Project</option></select></label>
          <label className="block"><span className="label">Title</span><input className="input" name="title" required placeholder="e.g. CI/CD pipeline project" /></label>
          <label className="block"><span className="label">Instructions</span><textarea className="input min-h-28" name="instructions" placeholder="What to build, what to submit (GitHub link, deployed URL…)" /></label>
          <label className="block"><span className="label">Due date (optional)</span><input className="input" type="date" name="due_on" /></label>
          <button className="btn">Add</button>
        </form>
      </div>
    );
  }

  if (tab === "tests") body = <Tests sb={sb} batchId={id} courseId={b.course_id} students={active} open={sp.open} />;

  if (tab === "messages") {
    const [{ data: qs }, { data: notes }] = await Promise.all([
      sb.from("tickets").select("id, subject, status, updated_at, profiles!tickets_student_id_fkey(full_name, email)").eq("batch_id", id).order("updated_at", { ascending: false }).limit(100),
      sb.from("announcements").select("id, title, body, until, created_at").eq("batch_id", id).order("created_at", { ascending: false }),
    ]);
    const open = (qs ?? []).filter((q) => q.status === "open");
    body = (
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <section className="card p-0"><h2 className="px-5 pt-5 font-bold text-navy">Questions from students ({open.length} waiting)</h2>
            <p className="muted px-5 text-sm">Students ask from their course page or Help & support. You get a bell and an email; they get your reply by email.</p>
            {qs?.length ? <ul className="mt-2 divide-y divide-line">{qs.map((q) => { const [label, tone] = TICKET_STATUS[q.status] ?? [q.status, ""]; return (
              <li key={q.id}><a href={`${base === "/admin" ? "/admin/support" : "/trainer/questions"}/${q.id}`} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-mist">
                <span><b className="text-navy">{q.subject}</b><span className="muted block text-xs">{q.profiles?.full_name || q.profiles?.email} · {when(q.updated_at)}</span></span>
                <span className={`pill ${tone}`}>{label}</span></a></li>); })}</ul> : <p className="muted px-5 pb-5 pt-2 text-sm">No questions yet.</p>}
          </section>
          <section className="card"><h2 className="font-bold text-navy">Announcements to this batch</h2>
            {notes?.length ? <ul className="mt-2 divide-y divide-line">{notes.map((n) => (
              <li key={n.id} className="py-3 text-sm"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold text-navy">{n.title}</p>
                <p className="muted text-xs">{when(n.created_at)}{n.until ? ` · shown until ${n.until}` : ""}{n.until && n.until < now.slice(0, 10) ? " (ended)" : ""}</p></div>
                <form action={deleteBatchAnnouncement}>{bid}<input type="hidden" name="id" value={n.id} /><Confirm message="Remove this announcement?" className="text-xs text-red-600 underline">Remove</Confirm></form></div>
                <p className="mt-1 whitespace-pre-line text-slate-700">{n.body}</p></li>))}</ul> : <p className="muted mt-2 text-sm">None yet.</p>}
          </section>
        </div>
        <form action={postBatchAnnouncement} className="card h-fit space-y-3">{bid}
          <h2 className="font-bold text-navy">Post an announcement</h2>
          <label className="block"><span className="label">Title</span><input className="input" name="title" required minLength={3} maxLength={150} placeholder="e.g. Saturday class moved to 11 am" /></label>
          <label className="block"><span className="label">Message</span><textarea className="input min-h-28" name="body" required maxLength={4000} /></label>
          <label className="block"><span className="label">Show until (optional)</span><input className="input" type="date" name="until" min={now.slice(0, 10)} /></label>
          <p className="muted text-xs">Shown on the dashboard of every student in {b.name}; each gets a bell and an email.</p>
          <button className="btn">Post</button>
        </form>
      </div>
    );
  }

  return (
    <>
      <PageTitle title={`${b.courses?.title} · ${b.name}`} sub={<><a className="underline" href={`${base}/batches`}>← {isAdmin ? "Batches" : "My batches"}</a> · starts {dayLabel(b.starts_on)}{b.ends_on ? ` · ends ${dayLabel(b.ends_on)}` : ""}{b.schedule ? ` · ${b.schedule}` : ""} · trainer: {b.trainer?.full_name || "not set"} · {active.length} student{active.length === 1 ? "" : "s"}</>} />
      <Flash ok={sp.ok} error={sp.error} />
      <nav className="mb-6 flex gap-1 overflow-x-auto rounded-xl bg-white p-1 ring-1 ring-line" aria-label="Batch sections">{TABS.map(([k, t]) => (
        <a key={k} href={link(k)} aria-current={tab === k ? "page" : undefined} className={`shrink-0 rounded-lg px-3 py-2 text-sm font-semibold ${tab === k ? "bg-brand text-white" : "text-slate-600 hover:bg-mist"}`}>{t}</a>))}</nav>
      {body}
    </>
  );
}
