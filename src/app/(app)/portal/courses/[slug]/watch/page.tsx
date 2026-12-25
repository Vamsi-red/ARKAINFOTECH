import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { playerFor } from "@/lib/video";
import { has } from "@/lib/roles";
import { lessonsOf } from "@/lib/lessons";
import { watchLesson } from "@/app/actions/student";

export const metadata: Metadata = { title: "Lessons" };
type Lesson = { id: string; title: string; sub?: string; url: string | null; notes?: string | null; file?: boolean }; // file: uploaded to our storage
const day = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

// The course's videos, then the batch's class recordings, played here with the list beside them.
export default async function Watch({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ v?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const { profile } = await requireStudent(`/portal/courses/${slug}/watch`);
  const sb = await createClient();
  const { data: course } = await sb.from("courses").select("id, title, slug").eq("slug", slug).maybeSingle();
  if (!course) notFound();
  const { data: enrolment } = await sb.from("enrolments").select("batch_id").eq("course_id", course.id).eq("student_id", profile.id).eq("status", "active").maybeSingle();
  if (!enrolment && profile.role !== "admin" && !has(profile, "manager")) redirect(`/portal/courses/${slug}`); // the course page explains (buy, or fee due)
  const bid = enrolment?.batch_id ?? null;
  const [{ vids, recs: classes }, { data: seen }] = await Promise.all([
    lessonsOf(sb, course.id, bid),
    sb.from("lessons_watched").select("lesson").eq("student_id", profile.id).eq("course_id", course.id),
  ]);
  const watched = new Set((seen ?? []).map((w) => w.lesson));
  const files = vids.filter((v) => v.file_path).map((v) => v.file_path!);
  const signed = files.length ? (await sb.storage.from("course-files").createSignedUrls(files, 3600)).data ?? [] : [];
  const lessons: Lesson[] = [
    ...vids.map((v) => ({ id: v.id, title: v.title, url: v.file_path ? signed.find((s) => s.path === v.file_path)?.signedUrl ?? null : v.url, notes: v.body, file: !!v.file_path })),
    ...classes.map((c) => ({ id: `s-${c.id}`, title: c.title || "Class recording", sub: `Class on ${day(c.starts_at)}`, url: c.recording_url, notes: c.notes })),
  ];
  const back = <a className="text-sm underline" href={`/portal/courses/${slug}`}>← {course.title}</a>;
  if (!lessons.length) return <><p className="mb-2">{back}</p><h1 className="h1">Lessons</h1><p className="card muted mt-4">No videos or recordings yet. Your trainer adds them after classes.</p></>;
  const i = Math.max(0, lessons.findIndex((l) => l.id === sp.v)), now = lessons[i];
  const play = now.url ? (now.file ? { kind: "video" as const, src: now.url } : playerFor(now.url)) : null;
  const safe = play && /^https:\/\//.test(play.src);
  const go = (l: Lesson) => `/portal/courses/${slug}/watch?v=${l.id}`;
  const done = watched.has(now.id), next = lessons[i + 1], count = lessons.filter((l) => watched.has(l.id)).length;
  // Ticks are for enrolled students (admins and content managers previewing see none).
  const tick = (on: boolean, label: string, then?: Lesson, cls = "btn-ghost") => (
    <form action={watchLesson}><input type="hidden" name="course_id" value={course.id} /><input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="lesson" value={now.id} /><input type="hidden" name="done" value={on ? "1" : "0"} />{then ? <input type="hidden" name="next" value={then.id} /> : null}
      <button className={cls}>{label}</button></form>);
  return (
    <>
      <p className="mb-2">{back}</p>
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <section className="min-w-0">
          <div className="overflow-hidden rounded-xl bg-navy">
            {safe && play.kind === "iframe" ? <iframe className="aspect-video w-full" src={play.src} title={now.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
              : safe && play.kind === "video" ? <video className="aspect-video w-full" src={play.src} controls preload="metadata" controlsList="nodownload" />
              : <div className="grid aspect-video place-items-center p-6 text-center text-white"><div><p className="font-semibold">This video plays on its own site.</p>
                  {safe ? <a className="btn mt-4 bg-white text-navy" href={play.src} target="_blank" rel="noopener">Open the video ↗</a> : <p className="mt-2 text-sm text-white/70">The link is missing. Ask your trainer to add it again.</p>}</div></div>}
          </div>
          <h1 className="mt-4 text-xl font-bold text-navy">{now.title}</h1>
          <p className="muted text-sm">{now.sub ? `${now.sub} · ` : ""}Lesson {i + 1} of {lessons.length}</p>
          {now.notes ? <p className="mt-3 whitespace-pre-line text-sm text-slate-700">{now.notes}</p> : null}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            {i > 0 ? <a className="btn-ghost" href={go(lessons[i - 1])}>← Previous</a> : <span />}
            <div className="flex flex-wrap items-center gap-3">
              {enrolment ? (done ? <span className="flex items-center gap-2 text-sm font-semibold text-emerald-700">✓ Watched {tick(false, "Undo", undefined, "text-xs font-normal text-slate-500 underline")}</span>
                : tick(true, next ? "Mark as watched" : "Mark as watched ✓", undefined, next ? "text-sm text-slate-600 underline" : "btn")) : null}
              {next ? (enrolment && !done ? tick(true, "Done, next lesson →", next, "btn") : <a className="btn" href={go(next)}>Next lesson →</a>) : null}
            </div>
          </div>
        </section>
        <nav className="card h-fit p-0" aria-label="Lessons"><h2 className="px-4 pt-4 text-sm font-bold uppercase tracking-wide text-slate-500">Lessons ({enrolment ? `${count} of ${lessons.length} watched` : lessons.length})</h2>
          <ol className="mt-2 max-h-[70vh] overflow-y-auto pb-2">{lessons.map((l, n) => (
            <li key={l.id}><a href={go(l)} aria-current={n === i ? "true" : undefined}
              className={`flex gap-3 px-4 py-2.5 text-sm ${n === i ? "bg-mist font-semibold text-navy" : "text-slate-700 hover:bg-mist"}`}>
              <span className={`w-5 shrink-0 text-right ${watched.has(l.id) && n !== i ? "text-emerald-600" : "text-slate-400"}`} aria-label={watched.has(l.id) ? "watched" : undefined}>{n === i ? "▶" : watched.has(l.id) ? "✓" : n + 1}</span><span className="min-w-0"><span className="block">{l.title}</span>{l.sub ? <span className="block text-xs text-slate-500">{l.sub}</span> : null}</span></a></li>))}</ol>
        </nav>
      </div>
    </>
  );
}
