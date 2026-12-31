import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { lockedCourses } from "@/lib/register";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { Flash, KindTag, PageTitle, paise } from "@/components/app/ui";
import { progressOf } from "@/lib/progress-core";
import { completionRule } from "@/lib/progress";
import { submitWork } from "@/app/actions/teaching";
import type { Module } from "@/lib/catalog";
import { todayIST } from "@/lib/enquiry-query";
import { niceDay } from "@/lib/hr";
import { has } from "@/lib/roles";
import { WORK_STATUS, accessOpen } from "@/lib/lms-core";
import Uploader from "@/components/app/Uploader";
import RenewButton from "./RenewButton";
import BatchChange from "./BatchChange";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Course" };
const when = (d: string) => new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const nowIso = () => new Date().toISOString();

export default async function CourseRoom({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const { profile } = await requireStudent(`/portal/courses/${slug}`);
  const sb = await createClient();
  const { data: course } = await sb.from("courses").select("*").eq("slug", slug).maybeSingle();
  if (!course) notFound();
  const { data: enrolment } = await sb.from("enrolments").select("id, certificate_code, batch_id, access_until").eq("course_id", course.id).eq("student_id", profile.id).eq("status", "active").maybeSingle();
  const today = todayIST(), renewFor = course.renewal_fee && course.validity_months ? `Renew for ${paise(course.renewal_fee * 100)} + GST` : null;
  if (enrolment?.access_until && !accessOpen(enrolment.access_until, today)) return ( // access ended: renew (or ask), the certificate stays
    <div className="card max-w-xl"><p className="pill bg-amber-50 text-amber-800">Access ended</p><h1 className="h1 mt-3">{course.title}</h1>
      <p className="mt-2 text-slate-600">Your access ended on {niceDay(enrolment.access_until)}. {renewFor ? <>Renew to get {course.validity_months} more months of lessons, classes, materials, tests and the community.</> : "Ask us to extend it."} Your progress, notes and certificate are kept.</p>
      <div className="mt-5 flex flex-wrap items-start gap-3">{renewFor ? <RenewButton slug={course.slug} label={renewFor} /> : null}<a className="btn-ghost" href="/portal/support">{renewFor ? "Questions? Ask us" : "Ask us to extend"}</a></div>
      {enrolment.certificate_code ? <p className="mt-4 text-sm"><a className="font-semibold text-brand-600 underline" href={`/certificate/${enrolment.certificate_code}`} target="_blank" rel="noopener">Your certificate</a></p> : null}</div>
  );
  const preview = !enrolment && (profile.role === "admin" || has(profile, "manager")); // staff "view as student"
  if (!enrolment && !preview) {
    const lock = (await lockedCourses(profile.id)).find((l) => l.courses.some((c) => c.slug === course.slug));
    if (lock) return ( // part-paid: say what's left instead of "buy"
      <div className="card max-w-xl"><p className="pill bg-amber-50 text-amber-800">Locked: fee due</p><h1 className="h1 mt-3">{course.title}</h1>
        <p className="mt-2 text-slate-600">You&apos;re enrolled. Paid {paise(lock.paid)} of {paise(lock.fee)}: pay the remaining <b>{paise(lock.balance)}</b> (+ 9% CGST + 9% SGST) to unlock your classes and materials.</p>
        <div className="mt-5 flex flex-wrap gap-3"><a className="btn" href={`/enrol/${lock.code}`}>Pay {paise(lock.balance)} to unlock</a><a className="btn-ghost" href={`/courses/${course.slug}`}>Course details</a></div></div>
    );
    return (
      <div className="card max-w-xl"><h1 className="h1">{course.title}</h1><p className="muted mt-2">You are not enrolled in this course yet.</p>
        <div className="mt-5 flex gap-3"><a className="btn" href={`/checkout/${course.slug}`}>Buy this course</a><a className="btn-ghost" href={`/courses/${course.slug}`}>Course details</a></div></div>
    );
  }
  const bid = enrolment?.batch_id ?? null;
  const [{ count: skillQs }, { data: myChecks }, { count: cardCount }] = await Promise.all([
    createAdminClient().from("skill_questions").select("id", { count: "exact", head: true }).eq("course_id", course.id),
    sb.from("skill_checks").select("kind").eq("course_id", course.id).eq("student_id", profile.id),
    sb.from("flashcards").select("id", { count: "exact", head: true }).eq("course_id", course.id),
  ]);
  const { data: resources } = await sb.from("course_resources").select("*").eq("course_id", course.id).or(bid ? `batch_id.is.null,batch_id.eq.${bid}` : "batch_id.is.null").order("sort_order");
  // their batch: classes, attendance, assignments, progress
  const now = nowIso();
  const [{ data: batch }, { data: sessions }, { data: tasks }] = bid ? await Promise.all([
    // their own batch (enrolment checked above), even when it's hidden from the website, e.g. running or full
    createAdminClient().from("batches").select("name, starts_on, ends_on, schedule, group_url, trainer_id").eq("id", bid).maybeSingle(),
    sb.from("class_sessions").select("id, starts_at, minutes, title, meet_url, recording_url, notes, cancelled_at, cancel_reason").eq("batch_id", bid).order("starts_at"),
    sb.from("assignments").select("id, kind, title, instructions, due_on").eq("batch_id", bid).order("created_at"),
  ]) : [{ data: null }, { data: [] }, { data: [] }];
  const heldIds = (sessions ?? []).filter((x) => x.starts_at <= now && !x.cancelled_at).map((x) => x.id);
  const [{ data: att }, { data: subs }, rule] = await Promise.all([
    heldIds.length ? sb.from("attendance").select("session_id, present").eq("student_id", profile.id).in("session_id", heldIds) : Promise.resolve({ data: [] }),
    tasks?.length ? sb.from("submissions").select("*").eq("student_id", profile.id).in("assignment_id", tasks.map((t) => t.id)) : Promise.resolve({ data: [] }),
    completionRule(),
  ]);
  // tests: RLS shows students only published ones in their batch (staff previewing see drafts, so filter)
  const { data: tests } = bid ? await sb.from("assessments").select("id, title, mode, instructions, due_on, minutes, pass_percent, max_marks, published_at, attempts").eq("batch_id", bid).not("published_at", "is", null).order("created_at") : { data: [] };
  const [{ data: myResults }, { data: myTries }] = tests?.length ? await Promise.all([
    sb.from("assessment_results").select("assessment_id, started_at, submitted_at, retake_started_at, score, max_score").eq("student_id", profile.id).in("assessment_id", tests.map((t) => t.id)),
    sb.from("assessment_attempts").select("assessment_id").eq("student_id", profile.id).in("assessment_id", tests.map((t) => t.id)),
  ]) : [{ data: [] }, { data: [] }];
  const scored = (myResults ?? []).filter((r) => r.score !== null && r.max_score);
  const testAvg = scored.length ? Math.round(scored.reduce((a, r) => a + (Number(r.score) / r.max_score!) * 100, 0) / scored.length) : null;

  const upcoming = (sessions ?? []).filter((x) => x.starts_at > now).slice(0, 5), past = (sessions ?? []).filter((x) => x.starts_at <= now).reverse();
  const here = `/portal/courses/${course.slug}`;
  // lessons as the player lists them (lib/lessons.ts): videos, then recordings of classes so far
  const lessonKeys = [...(resources ?? []).filter((r) => r.kind === "video").map((r) => r.id), ...past.filter((c) => c.recording_url).map((c) => `s-${c.id}`)];
  const { data: seen } = enrolment && lessonKeys.length ? await sb.from("lessons_watched").select("lesson").eq("student_id", profile.id).eq("course_id", course.id) : { data: [] };
  const seenCount = lessonKeys.filter((k) => (seen ?? []).some((w) => w.lesson === k)).length;
  const prog = progressOf({ held: heldIds, marked: new Set((att ?? []).map((a) => a.session_id)), present: new Set((att ?? []).filter((a) => a.present).map((a) => a.session_id)),
    assignments: (tasks ?? []).map((t) => t.id), subs: new Map((subs ?? []).map((x) => [x.assignment_id, x.status])), minAttendance: rule.minAttendance, lessons: { watched: seenCount, total: lessonKeys.length } });
  // private files: short-lived signed links (RLS on storage checks the enrolment again)
  const files = (resources ?? []).filter((r) => r.file_path).map((r) => r.file_path!);
  const signed = files.length ? (await sb.storage.from("course-files").createSignedUrls(files, 3600)).data ?? [] : [];
  const fileUrl = (p: string) => signed.find((s) => s.path === p)?.signedUrl;
  const workFiles = (subs ?? []).filter((x) => x.file_path).map((x) => x.file_path!);
  const workSigned = workFiles.length ? (await sb.storage.from("submission-files").createSignedUrls(workFiles, 3600)).data ?? [] : [];
  const workUrl = (p: string) => workSigned.find((s) => s.path === p)?.signedUrl ?? undefined;
  const fileName = (p: string) => p.split("/").at(-1)!.replace(/^\d+-/, "");
  const modules = (Array.isArray(course.syllabus) ? course.syllabus : []) as Module[];
    return (
    <>
      <PageTitle title={course.title} sub={`${course.mode}${course.duration ? ` · ${course.duration}` : ""}`}>
        <a className="btn-ghost" href={`/portal/courses/${course.slug}/community`}>Community</a><a className="btn-ghost" href={`/courses/${course.slug}`}>Public course page</a>
      </PageTitle>
      {preview ? <p className="mb-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">Student view preview. This is what enrolled students see{course.published ? "" : " (course is still a draft)"}. <a className="underline" href={`/${profile.role}/courses/${course.id}`}>Back to editing</a></p> : null}
      {enrolment?.certificate_code ? <p className="mb-6 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-emerald-200">You have completed this course. <a className="font-semibold underline" href={`/certificate/${enrolment.certificate_code}`} target="_blank" rel="noopener">View &amp; share your certificate</a></p> : null}
      <Flash ok={sp.ok} error={sp.error} />
      {enrolment?.access_until ? (() => { const left = Math.round((Date.parse(enrolment.access_until) - Date.parse(today)) / 864e5); return (
        <div className={`mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm ring-1 ${left <= 30 ? "bg-amber-50 text-amber-900 ring-amber-200" : "bg-mist text-slate-600 ring-line"}`}>
          <span>Your access runs until <b>{niceDay(enrolment.access_until)}</b>{left <= 30 ? ` (${left === 0 ? "ends today" : `${left} day${left === 1 ? "" : "s"} left`})` : ""}.</span>
          {left <= 30 && renewFor ? <RenewButton slug={course.slug} label={`${renewFor} (adds ${course.validity_months} months)`} /> : null}</div>); })() : null}
      {skillQs && !preview && !myChecks?.some((c) => c.kind === "before") ? <a href={`${here}/skills`} className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-sky-50 px-4 py-3 text-sm text-navy ring-1 ring-sky-100 hover:ring-brand">
        <span><b>Take the {Math.max(2, Math.round((skillQs ?? 0) / 2))}-minute skill check</b> before you start, so you can see how much you learn by the end.</span><span className="font-semibold underline">Start</span></a> : null}
      {batch ? (
        <div className="mb-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
          <section className="card">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-navy">Your batch: {batch.name}</h2>
              <span className="flex flex-wrap gap-2">{batch.trainer_id && !preview ? <a className="btn-ghost !py-1.5" href={`/portal/support?to=${bid}`}>Ask your trainer</a> : null}
                {batch.group_url ? <a className="btn !py-1.5" href={batch.group_url} target="_blank" rel="noopener">Join the batch group</a> : null}</span></div>
            <p className="label">Next classes</p>
            {upcoming.length ? <ul className="mb-4 divide-y divide-line">{upcoming.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"><div><b className="text-navy">{when(c.starts_at)}</b> · {c.minutes} min<p className="text-slate-500">{c.title || "Class"}{c.notes ? ` · ${c.notes}` : ""}</p></div>
                {c.cancelled_at ? <span className="pill bg-slate-100 text-slate-600">Cancelled{c.cancel_reason ? `: ${c.cancel_reason}` : ""}</span> : c.meet_url ? <a className="btn !py-1.5" href={c.meet_url} target="_blank" rel="noopener">Join class</a> : <span className="muted text-xs">Link coming soon</span>}</li>))}</ul>
              : <p className="muted mb-4 text-sm">No upcoming classes scheduled yet.</p>}
            {past.length ? <details><summary className="label cursor-pointer">Past classes and recordings ({past.length})</summary>
              <ul className="divide-y divide-line">{past.map((c) => {
                const a = (att ?? []).find((x) => x.session_id === c.id);
                return <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span>{when(c.starts_at)} · {c.title || "Class"}{c.cancelled_at ? <span className="muted"> · cancelled</span> : null}</span>
                  <span className="flex items-center gap-3">{a ? <span className={a.present ? "text-emerald-700" : "text-red-600"}>{a.present ? "Present" : "Absent"}</span> : null}{c.recording_url ? <a className="underline" href={`${here}/watch?v=s-${c.id}`}>Recording</a> : null}</span></li>;
              })}</ul></details> : null}
          </section>
          <section className="card">
            <h2 className="mb-3 text-lg font-bold text-navy">Your progress</h2>
            <div className="mb-2 h-3 rounded-full bg-mist"><div className="h-3 rounded-full bg-brand" style={{ width: `${prog.completion}%` }} /></div>
            <p className="mb-4 text-sm text-slate-600">{prog.completion}% complete</p>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg bg-mist p-3"><dt className="text-slate-500">Attendance</dt><dd className="text-xl font-bold text-navy">{prog.attendance === null ? "-" : `${prog.attendance}%`}</dd><dd className="text-xs text-slate-500">{prog.attended}/{prog.taken} classes</dd></div>
              <div className="rounded-lg bg-mist p-3"><dt className="text-slate-500">Assignments</dt><dd className="text-xl font-bold text-navy">{prog.approved}/{prog.total}</dd><dd className="text-xs text-slate-500">approved</dd></div>
              {lessonKeys.length ? <div className="rounded-lg bg-mist p-3"><dt className="text-slate-500">Lessons</dt><dd className="text-xl font-bold text-navy">{seenCount}/{lessonKeys.length}</dd><dd className="text-xs text-slate-500">watched</dd></div> : null}
              {tests?.length ? <div className={`${lessonKeys.length ? "" : "col-span-2 "}rounded-lg bg-mist p-3`}><dt className="text-slate-500">Tests</dt><dd className="text-xl font-bold text-navy">{testAvg === null ? "-" : `${testAvg}% average`}</dd><dd className="text-xs text-slate-500">{scored.length} of {tests.length} done</dd></div> : null}
            </dl>
            {!preview ? <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm"><a className="font-semibold text-brand-600 underline" href="/portal/progress">My progress</a><a className="font-semibold text-brand-600 underline" href={`${here}/notes`}>My notes &amp; bookmarks</a>
              <a className="font-semibold text-brand-600 underline" href={`${here}/community`}>Community</a><a className="font-semibold text-brand-600 underline" href="/portal/classes">Live classes</a>
              <a className="font-semibold text-brand-600 underline" href={`${here}/revise`}>Revise{cardCount ? ` (${cardCount} cards)` : ""}</a>{skillQs ? <a className="font-semibold text-brand-600 underline" href={`${here}/skills`}>Skill check</a> : null}<a className="font-semibold text-brand-600 underline" href="/portal/plan">My plan</a></p> : null}
            <p className="muted mt-3 text-xs">Certificate: at least {rule.minAttendance}% attendance and every assignment approved{batch.ends_on ? `, issued after the batch ends (${dayLabel(batch.ends_on)})` : ""}.</p>
          </section>
        </div>
      ) : null}
      {enrolment && !preview ? <BatchChange enrolmentId={enrolment.id} courseId={course.id} slug={course.slug} current={bid} today={today} /> : null}
      {tasks?.length ? (
        <section id="assignments" className="card mb-6 scroll-mt-6"><h2 className="mb-3 text-lg font-bold text-navy">Assignments &amp; projects</h2>
          <ul className="space-y-4">{tasks.map((t) => {
            const mine = (subs ?? []).find((x) => x.assignment_id === t.id);
            return (
              <li key={t.id} id={`work-${t.id}`} className="scroll-mt-6 rounded-xl p-4 ring-1 ring-line">
                <div className="flex flex-wrap items-center justify-between gap-2"><b className="text-navy">{t.title}{t.kind === "project" ? <span className="pill ml-2 bg-blue-50 text-brand-600">Project</span> : null}</b>
                  <span className="flex gap-2 text-xs">{t.due_on ? <span className="pill bg-mist text-slate-600">due {dayLabel(t.due_on)}</span> : null}
                    {mine ? <span className={`pill ${WORK_STATUS[mine.status]?.cls}`}>{WORK_STATUS[mine.status]?.label}{mine.status === "approved" && mine.grade ? ` · ${mine.grade}` : ""}</span> : <span className="pill bg-mist text-slate-500">Not started</span>}</span></div>
                {t.instructions ? <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{t.instructions}</p> : null}
                {mine ? <p className="mt-2 flex flex-wrap gap-x-4 text-sm">{mine.url ? <a className="break-all text-brand-600 underline" href={mine.url} target="_blank" rel="noopener">{mine.url}</a> : null}
                  {mine.file_path ? <a className="text-brand-600 underline" href={workUrl(mine.file_path)} target="_blank" rel="noopener">{fileName(mine.file_path)}</a> : null}</p> : null}
                {mine?.feedback ? <p className="mt-2 rounded-lg bg-mist p-3 text-sm"><b>Trainer feedback:</b> {mine.feedback}{mine.grade && mine.status !== "approved" ? ` (${mine.grade})` : ""}</p> : null}
                {mine?.status !== "approved" && !preview ? (
                  <form action={submitWork} className="mt-3 grid gap-2 sm:grid-cols-2"><input type="hidden" name="assignment_id" value={t.id} /><input type="hidden" name="back" value={here} />
                    <label className="block"><span className="label">Link to your work</span><input className="input" name="url" type="url" defaultValue={mine?.url ?? ""} placeholder="https://github.com/you/project" /></label>
                    <Uploader bucket="submission-files" folder={`${profile.id}/${t.id}`} name="file_path" accept="image/*,.pdf,.zip,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.ipynb,.py,.sql,.java,.js,.html" label={mine?.file_path ? "Replace the file (optional, up to 10 MB)" : "Or a file or screenshot (up to 10 MB)"} />
                    <input className="input sm:col-span-2" name="note" maxLength={1000} defaultValue={mine?.note ?? ""} placeholder="Note for your trainer (optional)" aria-label="Note" />
                    <div className="sm:col-span-2"><button className="btn">{mine ? "Resubmit" : "Submit"}</button></div></form>
                ) : null}
              </li>);
          })}</ul></section>
      ) : null}
      {tests?.length ? (
        <section id="tests" className="card mb-6 scroll-mt-6"><h2 className="mb-3 text-lg font-bold text-navy">Tests &amp; exams</h2>
          <ul className="divide-y divide-line">{tests.map((t) => {
            const r = (myResults ?? []).find((x) => x.assessment_id === t.id), closed = !!t.due_on && t.due_on < today;
            const p = r?.score != null && r.max_score ? Math.round((Number(r.score) / r.max_score) * 100) : null;
            const take = `${here}/tests/${t.id}`;
            return (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div><b className="text-navy">{t.title}</b>
                  <p className="text-slate-500">{t.mode === "online" ? `Online test${t.minutes ? ` · ${t.minutes} min` : ""}${t.due_on ? ` · by ${niceDay(t.due_on)}` : ""}` : `Exam${t.due_on ? ` on ${niceDay(t.due_on)}` : ""} · ${t.max_marks} marks`} · pass {t.pass_percent}%</p></div>
                <div className="flex items-center gap-3">
                  {p !== null ? <><span className="font-semibold text-navy">{Number(r!.score)}/{r!.max_score} ({p}%)</span><span className={`pill ${p >= t.pass_percent ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{p >= t.pass_percent ? "Passed" : "Not passed"}</span>
                    {t.mode === "online" ? (r!.retake_started_at ? <a className="btn !py-1.5" href={take}>Continue retake</a>
                      : <a className="text-brand-600 underline" href={take}>{!closed && 1 + (myTries ?? []).filter((x) => x.assessment_id === t.id).length < t.attempts ? "Review or retake" : "Review"}</a>) : null}</>
                    : t.mode === "offline" ? <span className="pill bg-mist text-slate-600">Marks not in yet</span>
                    : r?.started_at ? <a className="btn !py-1.5" href={take}>Continue</a>
                    : closed ? <span className="pill bg-mist text-slate-600">Missed</span>
                    : preview ? <span className="muted text-xs">Students start it here</span>
                    : <a className="btn !py-1.5" href={take}>Start test</a>}
                </div>
              </li>);
          })}</ul></section>
      ) : null}
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <section className="card">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-lg font-bold text-navy">Learning resources</h2>
            {(resources ?? []).some((r) => r.kind === "video") || past.some((c) => c.recording_url) ? <a className="text-sm font-semibold text-brand-600 underline" href={`${here}/watch`}>Watch lessons{enrolment ? <span className="font-normal text-slate-500 no-underline"> · {seenCount} of {lessonKeys.length} watched</span> : null}</a> : null}</div>
          {resources?.length ? (
            <ul className="divide-y divide-line">{resources.map((r) => {
              const href = r.kind === "video" ? `${here}/watch?v=${r.id}` : r.file_path ? fileUrl(r.file_path) : r.url;
              return (
                <li key={r.id} className="py-3">
                  <div className="flex items-start gap-3"><span className="mt-0.5 shrink-0"><KindTag kind={r.kind} /></span>
                    <div className="min-w-0 flex-1"><p className="font-semibold">{href ? <a className="text-navy underline decoration-line underline-offset-4 hover:decoration-brand" href={href} {...(r.kind === "video" ? {} : { target: "_blank", rel: "noopener" })}>{r.title}</a> : r.title}</p>
                      {r.body ? <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{r.body}</p> : null}</div></div>
                </li>
              );
            })}</ul>
          ) : <p className="muted">Your trainer will add class links, recordings and materials here. For anything urgent, message us on WhatsApp.</p>}
        </section>
        <section className="card">
          <h2 className="mb-4 text-lg font-bold text-navy">Syllabus</h2>
          <ol className="space-y-3">{modules.map((m, i) => (
            <li key={m.title} className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-mist text-xs font-bold text-navy">{i + 1}</span>
              <div><p className="font-semibold">{m.title}</p><p className="text-sm text-slate-600">{m.description}</p></div></li>
          ))}</ol>
          {course.syllabus_pdf_url ? <a className="btn-ghost mt-5" href={course.syllabus_pdf_url} target="_blank" rel="noopener">Download brochure (PDF)</a> : null}
        </section>
      </div>
    </>
  );
}
