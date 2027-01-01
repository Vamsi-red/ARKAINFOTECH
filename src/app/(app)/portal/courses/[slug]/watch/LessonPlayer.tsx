"use client";
import { useEffect, useRef, useState } from "react";
import { addNote, deleteNote, lessonEnded } from "@/app/actions/student";
import { askDoubt } from "@/app/actions/support";
import { clock } from "@/lib/lms-core";
import { TICKET_STATUS } from "@/lib/support";
import Uploader from "@/components/app/Uploader";

type Note = { id: string; body: string; at_second: number | null };
type Track = { courseId: string; slug: string; lesson: string };
type Doubts = { me: string; trainer: boolean; list: { id: string; subject: string; status: string }[] };
const YT = ["https://www.youtube-nocookie.com", "https://www.youtube.com"], VIMEO = "https://player.vimeo.com";
const BUNNY = /^https:\/\/(player|iframe)\.mediadelivery\.net$/; // uploaded videos (Bunny Stream), driven through the player.js protocol
const pj = (method: string, value: unknown) => ({ context: "player.js", version: "0.0.11", method, value, listener: method === "addEventListener" ? String(value) : undefined });

// The video, plus what the page can't do on the server: start where they left off, report where they are every minute
// (for resuming and learning time), mark the lesson watched when the video ends and count down to the next one,
// and notes at the current second. Uploaded videos (our own or on Bunny), YouTube and Vimeo report their position; other embeds just play.
// `lock` (a student's first watch): going back and rewatching are free, jumping past the furthest point watched snaps back to it,
// and the lesson counts as watched only when played to the end (the server checks the speed too: lessonEnded, lesson-tick).
export default function LessonPlayer({ kind, src, captions, title, start, lock = false, furthest = 0, next, track, notes, doubts, children }: {
  kind: "iframe" | "video"; src: string; captions?: string | null; title: string; start: number; lock?: boolean; furthest?: number; next: string | null; track: Track | null; notes: Note[]; doubts: Doubts | null;
  children: React.ReactNode; // the lesson's title and buttons, between the video and the notes
}) {
  const frame = useRef<HTMLIFrameElement>(null), video = useRef<HTMLVideoElement>(null);
  const pos = useRef(start), endedOnce = useRef(false);
  const [now, setNow] = useState(start), [count, setCount] = useState<number | null>(null), [blocked, setBlocked] = useState(false);
  const far = useRef(Math.max(furthest, start)), dur = useRef(0), last = useRef({ s: start, t: 0 }), away = useRef(false);
  const yt = kind === "iframe" && YT.some((o) => src.startsWith(o)), vimeo = kind === "iframe" && src.startsWith(VIMEO), bunny = kind === "iframe" && BUNNY.test(src.split("/").slice(0, 3).join("/"));
  const timed = kind === "video" || yt || vimeo || bunny;
  // fixed when the lesson opens: saving a note or a tick re-renders the page with a fresh signed link and position, which mustn't restart the video
  const [url] = useState(() => yt ? `${src}&enablejsapi=1${start ? `&start=${start}` : ""}` : vimeo && start ? `${src}#t=${start}s` : bunny && start ? `${src}&t=${start}` : src);
  const at = (s: number) => {
    // a step bigger than playback could make since the last report (up to 2x speed) is a jump; only one past `far` is stopped.
    // ponytail: wall-clock gaps count for at most 3 s while the page is in front, so pausing a while doesn't earn a skip
    const t = performance.now(), l = last.current, gap = l.t ? (t - l.t) / 1000 : Infinity;
    last.current = { s, t };
    if (lock && s > far.current + 1 && s - l.s > (away.current ? gap : Math.min(gap, 3)) * 2.5 + 2) { seek(far.current); setBlocked(true); return; }
    away.current = false;
    if (s > far.current) far.current = s;
    pos.current = s; setNow(Math.floor(s));
  };
  const length = (d: unknown) => { if (typeof d === "number" && d > 0 && Number.isFinite(d)) dur.current = d; };
  const post = (msg: object, origin: string) => frame.current?.contentWindow?.postMessage(JSON.stringify(msg), origin);

  function ended() {
    if (lock && dur.current && far.current < dur.current - 10) { seek(far.current); setBlocked(true); return; } // dragged to the end
    if (endedOnce.current) return;
    endedOnce.current = true;
    if (track) lessonEnded(track.courseId, track.slug, track.lesson, far.current, dur.current).catch(() => {});
    if (next) setCount(5);
  }
  function seek(s: number) {
    if (video.current) { video.current.currentTime = s; video.current.play().catch(() => {}); }
    else if (yt) post({ event: "command", func: "seekTo", args: [s, true], id: 1, channel: "widget" }, "*");
    else if (vimeo) post({ method: "setCurrentTime", value: s }, VIMEO);
    else if (bunny) post(pj("setCurrentTime", s), "*");
    at(s);
  }

  // YouTube, Vimeo and Bunny tell the page where the video is through messages, once asked to.
  useEffect(() => {
    if (!yt && !vimeo && !bunny) return;
    let heard = false, tries = 0;
    const ask = () => {
      if (yt) post({ event: "listening", id: 1, channel: "widget" }, "*");
      else if (bunny) { post(pj("addEventListener", "timeupdate"), "*"); post(pj("addEventListener", "ended"), "*"); }
      else { post({ method: "addEventListener", value: "timeupdate" }, VIMEO); post({ method: "addEventListener", value: "ended" }, VIMEO); }
    };
    const timer = setInterval(() => { if (heard || ++tries > 20) clearInterval(timer); else ask(); }, 500);
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || (!YT.includes(e.origin) && e.origin !== VIMEO && !BUNNY.test(e.origin))) return;
      let d: { event?: string; info?: { currentTime?: number; duration?: number; playerState?: number } | number; data?: { seconds?: number; duration?: number }; value?: { seconds?: number; duration?: number } };
      try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch { return; }
      heard = true;
      if (d.event === "ready") ask(); // Vimeo and Bunny: listen once it's ready
      if (typeof d.info === "object" && d.info) { length(d.info.duration); if (typeof d.info.currentTime === "number") at(d.info.currentTime); if (d.info.playerState === 0) ended(); }
      if (d.event === "onStateChange" && d.info === 0) ended();
      if (d.event === "timeupdate" && typeof d.data?.seconds === "number") { length(d.data.duration); at(d.data.seconds); }
      if (d.event === "timeupdate" && typeof d.value?.seconds === "number") { length(d.value.duration); at(d.value.seconds); } // Bunny (player.js)
      if (d.event === "ended") ended();
    };
    addEventListener("message", onMessage);
    return () => { clearInterval(timer); removeEventListener("message", onMessage); };
  }, [yt, vimeo, bunny]); // eslint-disable-line react-hooks/exhaustive-deps

  // Report on opening, every minute while the page is in front, when it comes back to the front, when it goes to the back and on leaving.
  useEffect(() => {
    if (!track) return;
    const tick = (open: boolean) => { // keepalive: still sent when the page is being left
      fetch("/api/lesson-tick", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ course: track.courseId, lesson: track.lesson, position: pos.current, furthest: far.current, open }) }).catch(() => {});
    };
    tick(true);
    const timer = setInterval(() => { if (document.visibilityState === "visible") tick(false); }, 60_000);
    const onVis = () => { if (document.visibilityState !== "visible") away.current = true; tick(document.visibilityState === "visible"); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", onVis); if (document.visibilityState === "visible") tick(false); }; // leaving the lesson saves where they were
  }, [track?.courseId, track?.lesson]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!blocked) return;
    const t = setTimeout(() => setBlocked(false), 4000);
    return () => clearTimeout(t);
  }, [blocked]);

  useEffect(() => {
    if (count === null || !next) return;
    if (count <= 0) { location.href = next; return; }
    const t = setTimeout(() => setCount(count - 1), 1000);
    return () => clearTimeout(t);
  }, [count, next]);

  return (
    <>
      <div className="relative overflow-hidden rounded-xl bg-navy">
        {kind === "video" ? <video ref={video} className="aspect-video w-full" src={url} controls preload="metadata" controlsList="nodownload"
            onLoadedMetadata={(e) => { const v = e.currentTarget; length(v.duration); if (start > 3 && start < v.duration - 5) v.currentTime = start; }}
            onTimeUpdate={(e) => at(e.currentTarget.currentTime)} onEnded={ended}>
            {captions ? <track kind="subtitles" src={captions} srcLang="en" label="Subtitles" default /> : null}</video>
          : <iframe ref={frame} className="aspect-video w-full" src={url} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
        {blocked ? <p role="status" className="absolute left-1/2 top-3 -translate-x-1/2 rounded-lg bg-navy/90 px-3 py-1.5 text-center text-sm text-white shadow">You can skip ahead after you&apos;ve watched this once.</p> : null}
        {count !== null ? <div className="absolute inset-0 grid place-items-center bg-navy/90 text-center text-white" role="status">
          <div><p className="text-sm text-white/70">{track ? "✓ Marked as watched" : "Lesson finished"}</p><p className="mt-1 text-lg font-bold">Next lesson in {count}…</p>
            <div className="mt-4 flex justify-center gap-3"><a className="btn bg-white text-navy" href={next!}>Play now</a>
              <button type="button" className="btn-ghost border-white/40 text-white" onClick={() => setCount(null)}>Stay here</button></div></div></div> : null}
      </div>
      {children}
      {track ? (
        <section id="notes" className="card mt-6 scroll-mt-6">
          <h2 className="font-bold text-navy">My notes <span className="font-normal text-slate-500">({notes.length})</span></h2>
          <p className="muted text-xs">Only you can see these. All your notes for this course: <a className="underline" href={`/portal/courses/${track.slug}/notes`}>My notes</a></p>
          {notes.length ? <ul className="mt-3 space-y-2">{notes.map((n) => (
            <li key={n.id} className="flex items-start justify-between gap-3 rounded-lg bg-mist/60 p-3 text-sm">
              <p className="min-w-0 whitespace-pre-line">{n.at_second !== null ? <button type="button" className="mr-2 font-mono text-xs font-semibold text-brand-600 underline" onClick={() => seek(n.at_second!)} aria-label={`Play from ${clock(n.at_second)}`}>{clock(n.at_second)}</button> : null}{n.body}</p>
              <form action={deleteNote}><input type="hidden" name="id" value={n.id} /><input type="hidden" name="slug" value={track.slug} /><input type="hidden" name="lesson" value={track.lesson} />
                <button className="text-xs text-slate-500 underline">Delete</button></form></li>))}</ul> : null}
          <form action={addNote} className="mt-3 space-y-2">
            <input type="hidden" name="course_id" value={track.courseId} /><input type="hidden" name="slug" value={track.slug} /><input type="hidden" name="lesson" value={track.lesson} />
            <input type="hidden" name="at_second" value={timed ? now : ""} />
            <textarea className="input min-h-16" name="body" required maxLength={2000} placeholder="Write a note: a command to remember, a question for later…" aria-label="Note" />
            <button className="btn-ghost">Add note{timed ? ` at ${clock(now)}` : ""}</button>
          </form>
        </section>
      ) : null}
      {track && doubts ? (
        <section id="doubts" className="card mt-6 scroll-mt-6">
          <h2 className="font-bold text-navy">Doubts about this lesson</h2>
          <p className="muted text-xs">{doubts.trainer ? "Your trainer" : "The Arka team"} answers in <a className="underline" href="/portal/support">Help &amp; support</a>; you get a notification and an email.</p>
          {doubts.list.length ? <ul className="mt-3 divide-y divide-line text-sm">{doubts.list.map((d) => { const [label, tone] = TICKET_STATUS[d.status] ?? [d.status, ""]; return (
            <li key={d.id}><a className="flex items-center justify-between gap-2 py-2 hover:underline" href={`/portal/support/${d.id}`}><span className="min-w-0">{d.subject}</span><span className={`pill shrink-0 ${tone}`}>{label}</span></a></li>); })}</ul> : null}
          <details className="mt-3">
            <summary className="btn-ghost cursor-pointer list-none">Ask a doubt{timed ? ` at ${clock(now)}` : ""}</summary>
            <form action={askDoubt} className="mt-3 space-y-2">
              <input type="hidden" name="course_id" value={track.courseId} /><input type="hidden" name="slug" value={track.slug} /><input type="hidden" name="lesson" value={track.lesson} />
              <input type="hidden" name="at_second" value={timed ? now : ""} />
              <textarea className="input min-h-20" name="body" required maxLength={4000} placeholder="What's not clear? Paste the error or the command you ran." aria-label="Your doubt" />
              <Uploader bucket="ticket-files" folder={doubts.me} name="file_path" accept="image/*,.pdf,.txt,.log" label="Screenshot (optional, up to 10 MB)" />
              <button className="btn">Send to {doubts.trainer ? "my trainer" : "the Arka team"}</button>
            </form>
          </details>
        </section>
      ) : null}
    </>
  );
}
