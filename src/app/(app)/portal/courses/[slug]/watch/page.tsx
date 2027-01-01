import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { playerFor, tracksTime } from "@/lib/video";
import { bunnyOn, embedUrl } from "@/lib/bunny";
import { has } from "@/lib/roles";
import { lessonsOf, type Lesson } from "@/lib/lessons";
import { accessOpen, clock } from "@/lib/lms-core";
import { todayIST } from "@/lib/enquiry-query";
import { createAdminClient } from "@/lib/supabase/admin";
import { bookmarkLesson, watchLesson } from "@/app/actions/student";
import LessonPlayer from "./LessonPlayer";

export const metadata: Metadata = { title: "Lessons" };
const day = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

// The course's videos, then the batch's class recordings, by module, played here with the list beside them.
export default async function Watch({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ v?: string; t?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const { profile } = await requireStudent(`/portal/courses/${slug}/watch`);
  const sb = await createClient();
  const { data: course } = await sb.from("courses").select("id, title, slug").eq("slug", slug).maybeSingle();
  if (!course) notFound();
  const { data: e } = await sb.from("enrolments").select("batch_id, access_until").eq("course_id", course.id).eq("student_id", profile.id).eq("status", "active").maybeSingle();
  const enrolment = e && accessOpen(e.access_until, todayIST()) ? e : null;
  if (!enrolment && profile.role !== "admin" && !has(profile, "manager")) redirect(`/portal/courses/${slug}`); // the course page explains (buy, fee due, or renew)
  const [{ lessons, groups }, { data: seen }, { data: marks }, { data: quizzes }] = await Promise.all([
    lessonsOf(sb, course.id, enrolment?.batch_id ?? null),
    sb.from("lessons_watched").select("lesson").eq("student_id", profile.id).eq("course_id", course.id),
    sb.from("lesson_progress").select("lesson, position, furthest, bookmarked, at").eq("student_id", profile.id).eq("course_id", course.id).order("at", { ascending: false }),
    enrolment?.batch_id ? sb.from("assessments").select("id, title, module").eq("batch_id", enrolment.batch_id).not("published_at", "is", null).not("module", "is", null) : Promise.resolve({ data: [] }),
  ]);
  const watched = new Set((seen ?? []).map((w) => w.lesson)), starred = new Set((marks ?? []).filter((m) => m.bookmarked).map((m) => m.lesson));
  const back = <a className="text-sm underline" href={`/portal/courses/${slug}`}>← {course.title}</a>;
  if (!lessons.length) return <><p className="mb-2">{back}</p><h1 className="h1">Lessons</h1><p className="card muted mt-4">No videos or recordings yet. Your trainer adds them after classes.</p></>;
  // no lesson picked: carry on with the one they were last on
  const i = Math.max(0, lessons.findIndex((l) => l.key === (sp.v ?? marks?.[0]?.lesson))), now = lessons[i];
  const url = now.file_path ? (await sb.storage.from("course-files").createSignedUrl(now.file_path, 3600)).data?.signedUrl ?? null : now.url;
  const play = now.bunny_id ? (bunnyOn() ? { kind: "iframe" as const, src: embedUrl(now.bunny_id) } : null) : url ? (now.file_path ? { kind: "video" as const, src: url } : playerFor(url)) : null;
  const safe = play && /^https:\/\//.test(play.src);
  const subs = play?.kind === "video" && !now.key.startsWith("s-") ? (await sb.from("lesson_captions").select("resource_id").eq("resource_id", now.key).maybeSingle()).data : null;
  const go = (l: Lesson) => `/portal/courses/${slug}/watch?v=${l.key}`;
  const done = watched.has(now.key), next = lessons[i + 1], count = lessons.filter((l) => watched.has(l.key)).length;
  const t = Number(sp.t), mine = (marks ?? []).find((m) => m.lesson === now.key), saved = mine?.position ?? 0, furthest = Math.max(mine?.furthest ?? 0, saved);
  // first watch of a video that reports where it is: no skipping ahead, and it counts as watched only when played to the end
  const lock = !!enrolment && !done && !!play && play.kind !== "link" && tracksTime(play);
  const want = sp.t !== undefined && Number.isInteger(t) && t >= 0 ? t : done ? 0 : saved; // a watched lesson starts again from the top
  const start = lock ? Math.min(want, furthest) : want;
  const [{ data: notes }, { data: asked }, { data: b }] = enrolment ? await Promise.all([
    sb.from("lesson_notes").select("id, body, at_second").eq("student_id", profile.id).eq("lesson", now.key).order("at_second", { nullsFirst: false }).order("created_at"),
    sb.from("tickets").select("id, subject, status").eq("student_id", profile.id).eq("lesson", now.key).order("created_at", { ascending: false }),
    enrolment.batch_id ? createAdminClient().from("batches").select("trainer_id").eq("id", enrolment.batch_id).maybeSingle() : Promise.resolve({ data: null }), // students can't read a batch's trainer
  ]) : [{ data: [] }, { data: [] }, { data: null }];
  const doubts = enrolment ? { me: profile.id, trainer: !!b?.trainer_id, list: asked ?? [] } : null;
  const hidden = (extra: Record<string, string>) => <>{Object.entries({ course_id: course.id, slug, lesson: now.key, ...extra }).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}</>;
  // Ticks are for enrolled students (admins and content managers previewing see none).
  const tick = (on: boolean, label: string, then?: Lesson, cls = "btn-ghost") => (
    <form action={watchLesson}>{hidden({ done: on ? "1" : "0", ...(then ? { next: then.key } : {}) })}<button className={cls}>{label}</button></form>);
  const info = <>
          <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0"><h1 className="text-xl font-bold text-navy">{now.title}</h1>
              <p className="muted text-sm">{now.module ? `${now.module} · ` : ""}{now.starts_at ? `Class on ${day(now.starts_at)} · ` : ""}Lesson {i + 1} of {lessons.length}
                {start > 3 && safe && play.kind !== "link" ? <> · Resumed at {clock(start)} (<a className="underline" href={`${go(now)}&t=0`}>start over</a>)</> : null}</p></div>
            {enrolment ? <form action={bookmarkLesson}>{hidden({ on: starred.has(now.key) ? "0" : "1" })}
              <button className={`btn-ghost !py-1.5 text-sm ${starred.has(now.key) ? "text-amber-600" : ""}`} aria-pressed={starred.has(now.key)}>{starred.has(now.key) ? "Bookmarked" : "Bookmark"}</button></form> : null}
          </div>
          {now.body ? <p className="mt-3 whitespace-pre-line text-sm text-slate-700">{now.body}</p> : null}
          {now.summary ? <div className="mt-3 rounded-xl bg-sky-50 p-4 text-sm ring-1 ring-sky-100"><p className="font-semibold text-navy">Key points</p><p className="mt-1 whitespace-pre-line text-slate-700">{now.summary}</p>
            <a className="mt-2 inline-block text-xs font-semibold text-brand-600 underline" href={`/portal/courses/${slug}/revise`}>Revise this course</a></div> : null}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            {i > 0 ? <a className="btn-ghost" href={go(lessons[i - 1])}>← Previous</a> : <span />}
            <div className="flex flex-wrap items-center gap-3">
              {enrolment ? (done ? <span className="flex items-center gap-2 text-sm font-semibold text-emerald-700">✓ Watched {tick(false, "Undo", undefined, "text-xs font-normal text-slate-500 underline")}</span>
                : lock ? <span className="text-sm text-slate-500">Watch to the end to mark it watched</span>
                : tick(true, next ? "Mark as watched" : "Mark as watched ✓", undefined, next ? "text-sm text-slate-600 underline" : "btn")) : null}
              {next ? (enrolment && !done && !lock ? tick(true, "Done, next lesson →", next, "btn") : <a className="btn" href={go(next)}>Next lesson →</a>) : null}
            </div>
          </div>
  </>;
  return (
    <>
      <p className="mb-2">{back}</p>
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <section className="min-w-0">
          {safe && play.kind !== "link" ? <LessonPlayer key={now.key} kind={play.kind} src={play.src} captions={subs ? `/api/captions/${now.key}` : null} title={now.title} start={start} lock={lock} furthest={furthest} next={next ? go(next) : null}
              track={enrolment ? { courseId: course.id, slug, lesson: now.key } : null} notes={notes ?? []} doubts={doubts}>{info}</LessonPlayer>
            : <><div className="grid aspect-video place-items-center rounded-xl bg-navy p-6 text-center text-white"><div><p className="font-semibold">This video plays on its own site.</p>
                {safe ? <a className="btn mt-4 bg-white text-navy" href={play.src} target="_blank" rel="noopener">Open the video ↗</a> : <p className="mt-2 text-sm text-white/70">The link is missing. Ask your trainer to add it again.</p>}</div></div>{info}</>}
        </section>
        <nav className="card h-fit p-0" aria-label="Lessons"><h2 className="px-4 pt-4 text-sm font-bold uppercase tracking-wide text-slate-500">Lessons ({enrolment ? `${count} of ${lessons.length} watched` : lessons.length})</h2>
          <div className="mt-2 max-h-[70vh] overflow-y-auto pb-2">{groups.map((g) => (
            <div key={g.name}>{groups.length > 1 ? <p className="flex justify-between gap-2 bg-mist/60 px-4 py-1.5 text-xs font-semibold text-slate-600"><span>{g.name}</span>{enrolment ? <span>{g.lessons.filter((l) => watched.has(l.key)).length}/{g.lessons.length}</span> : null}</p> : null}
              <ol>{g.lessons.map((l) => { const n = lessons.indexOf(l); return (
                <li key={l.key}><a href={go(l)} aria-current={n === i ? "true" : undefined}
                  className={`flex gap-3 px-4 py-2.5 text-sm ${n === i ? "bg-mist font-semibold text-navy" : "text-slate-700 hover:bg-mist"}`}>
                  <span className={`w-5 shrink-0 text-right ${watched.has(l.key) && n !== i ? "text-emerald-600" : "text-slate-400"}`} aria-label={watched.has(l.key) ? "watched" : undefined}>{n === i ? "→" : watched.has(l.key) ? "✓" : n + 1}</span>
                  <span className="min-w-0 flex-1"><span className="block">{l.title}</span>{l.starts_at ? <span className="block text-xs text-slate-500">Class on {day(l.starts_at)}</span> : null}</span>
                  {starred.has(l.key) ? <span className="text-xs text-amber-500" title="Bookmarked" aria-label="bookmarked">●</span> : null}</a></li>); })}</ol>
              {(quizzes ?? []).filter((q) => q.module === g.name || (groups.length === 1 && !groups.some((x) => x.name === q.module))).map((q) => (
                <a key={q.id} href={`/portal/courses/${slug}/tests/${q.id}`} className="flex gap-3 px-4 py-2 text-sm font-semibold text-brand-600 hover:bg-mist"><span className="w-5 shrink-0" aria-hidden="true" />Module quiz: {q.title}</a>))}</div>))}</div>
        </nav>
      </div>
    </>
  );
}
