import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { RATE_CLASS_DAYS, accessOpen, classOn } from "@/lib/lms-core";
import { Flash, KindTag, PageTitle } from "@/components/app/ui";
import { cantMakeIt, rateClass, undoCantMakeIt } from "@/app/actions/student";
import ClassChat from "@/components/app/ClassChat";

export const metadata: Metadata = { title: "Live classes" };
const when = (d: string) => new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// Every live class across the student's batches: what's coming up (join), what's been held (attendance, recording),
// and the materials the trainer added for each class.
export default async function Classes({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ profile }, sp] = await Promise.all([requireStudent("/portal/classes"), searchParams]);
  const sb = await createClient(), today = todayIST();
  const { data: mine } = await sb.from("enrolments").select("batch_id, access_until, courses(title, slug)").eq("student_id", profile.id).eq("status", "active").not("batch_id", "is", null);
  const open = (mine ?? []).filter((e) => accessOpen(e.access_until, today));
  const ids = open.map((e) => e.batch_id!);
  const { data: sessions } = ids.length ? await sb.from("class_sessions").select("id, batch_id, starts_at, minutes, title, meet_url, recording_url, notes, cancelled_at, cancel_reason").in("batch_id", ids).order("starts_at") : { data: [] };
  const all = sessions ?? [], now = new Date().toISOString();
  const held = all.filter((s) => s.starts_at <= now && !s.cancelled_at).map((s) => s.id);
  const [{ data: att }, { data: mats }] = all.length ? await Promise.all([
    held.length ? sb.from("attendance").select("session_id, present").eq("student_id", profile.id).in("session_id", held) : Promise.resolve({ data: [] }),
    sb.from("course_resources").select("id, title, kind, url, file_path, body, session_id").in("session_id", all.map((s) => s.id)),
  ]) : [{ data: [] }, { data: [] }];
  const files = (mats ?? []).filter((m) => m.file_path).map((m) => m.file_path!);
  const signed = files.length ? (await sb.storage.from("course-files").createSignedUrls(files, 3600)).data ?? [] : [];
  const course = (b: string) => open.find((e) => e.batch_id === b)?.courses;
  // live now: started within its length (plus 15 minutes either side)
  const t = Date.parse(now), live = (s: (typeof all)[number]) => classOn(s, t);
  const upcoming = all.filter((s) => live(s) || s.starts_at > now).slice(0, 30), past = all.filter((s) => s.starts_at <= now && !live(s)).reverse().slice(0, 60);
  const rateable = past.filter((s) => !s.cancelled_at && t - Date.parse(s.starts_at) <= RATE_CLASS_DAYS * 864e5 && (att ?? []).find((x) => x.session_id === s.id)?.present !== false).map((s) => s.id);
  const shown = [...upcoming, ...past].map((s) => s.id);
  const [{ data: said }, { data: away }, { data: rated }] = shown.length ? await Promise.all([
    past.length ? sb.from("class_messages").select("session_id").in("session_id", past.map((s) => s.id)) : Promise.resolve({ data: [] }),
    sb.from("class_absences").select("session_id, reason").eq("student_id", profile.id).in("session_id", shown),
    sb.from("class_feedback").select("session_id, rating, comment").eq("student_id", profile.id).in("session_id", shown),
  ]) : [{ data: [] }, { data: [] }, { data: [] }];
  const chatted = new Set((said ?? []).map((m) => m.session_id));
  const sid = (id: string) => <input type="hidden" name="session_id" value={id} />;
  // Before a class: "Can't make it?" with a reason, which the trainer sees on the attendance list.
  const Away = ({ id }: { id: string }) => { const a = (away ?? []).find((x) => x.session_id === id); return a ? (
    <form action={undoCantMakeIt} className="mt-1.5 text-sm text-amber-800">{sid(id)}You told your trainer you can&apos;t make it ({a.reason}). <button className="font-semibold underline">I can come after all</button></form>
  ) : (
    <details className="mt-1.5 text-sm"><summary className="cursor-pointer text-slate-500">Can&apos;t make it?</summary>
      <form action={cantMakeIt} className="mt-2 flex flex-wrap gap-2">{sid(id)}<input className="input !w-72 !py-1.5" name="reason" required minLength={2} maxLength={300} placeholder="Why, in a few words (your trainer sees this)" aria-label="Why you can't make it" /><button className="btn-ghost !py-1.5">Tell my trainer</button></form>
    </details>); };
  // After a class (for RATE_CLASS_DAYS days, unless marked absent): a 1 to 5 rating and an optional comment.
  const Rate = ({ id }: { id: string }) => { const r = (rated ?? []).find((x) => x.session_id === id); return (
    <details className="mt-1.5 text-sm" open={!r && id === rateable[0]}><summary className="cursor-pointer text-slate-500">{r ? <>You rated this class <b className="text-navy">{r.rating}/5</b> · Change</> : "How was this class? Rate it"}</summary>
      <form action={rateClass} className="mt-2 space-y-2">{sid(id)}
        <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Rating, 1 (poor) to 5 (excellent)">{[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg font-semibold ring-1 ring-line has-[:checked]:bg-brand has-[:checked]:text-white"><input type="radio" name="rating" value={n} required defaultChecked={r?.rating === n} className="sr-only" />{n}</label>))}
          <span className="muted ml-1 text-xs">1 poor · 5 excellent</span></div>
        <input className="input !py-1.5" name="comment" maxLength={1000} defaultValue={r?.comment ?? ""} placeholder="What went well, or what could be better? (optional)" aria-label="Comment" />
        <p className="muted text-xs">Your trainer sees the average and comments, not your name.</p>
        <button className="btn-ghost !py-1.5">{r ? "Update rating" : "Send rating"}</button></form>
    </details>); };
  const Materials = ({ id }: { id: string }) => { const list = (mats ?? []).filter((m) => m.session_id === id); return list.length ? (
    <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm">{list.map((m) => { const c = course(all.find((s) => s.id === id)!.batch_id);
      const href = m.kind === "video" && c ? `/portal/courses/${c.slug}/watch?v=${m.id}` : m.file_path ? signed.find((x) => x.path === m.file_path)?.signedUrl : m.url;
      return <li key={m.id}>{href ? <a className="text-brand-600 underline" href={href} {...(m.kind === "video" ? {} : { target: "_blank", rel: "noopener" })}><KindTag kind={m.kind} />{m.title}</a> : <span title={m.body ?? undefined}><KindTag kind={m.kind} />{m.title}</span>}</li>; })}</ul>) : null; };
  return (
    <>
      <PageTitle title="Live classes" sub="Your upcoming classes with their join links, and past classes with recordings, attendance and materials." />
      <Flash ok={sp.ok} error={sp.error} />
      {!open.length ? <p className="card muted">You&apos;re not in a batch yet. Once you are, your class times and join links show here.</p> : null}
      {open.length ? <section className="card mb-6"><h2 className="mb-2 font-bold text-navy">Coming up</h2>
        {upcoming.length ? <ul className="divide-y divide-line">{upcoming.map((s) => { const c = course(s.batch_id); return (
          <li key={s.id} id={`c-${s.id}`} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div className="min-w-0"><p className="text-sm"><b className="text-navy">{when(s.starts_at)}</b> · {s.minutes} min {live(s) ? <span className="pill ml-1 bg-red-50 text-red-700">● Live now</span> : null}</p>
              <p className="text-sm text-slate-600">{s.title || "Class"} · {c?.title}{s.notes ? ` · ${s.notes}` : ""}</p><Materials id={s.id} />{!s.cancelled_at && !live(s) ? <Away id={s.id} /> : null}</div>
            {s.cancelled_at ? <span className="pill bg-slate-100 text-slate-600">Cancelled{s.cancel_reason ? `: ${s.cancel_reason}` : ""}</span>
              : s.meet_url ? <a className={live(s) ? "btn" : "btn-ghost !py-1.5"} href={s.meet_url} target="_blank" rel="noopener">Join class</a> : <span className="muted text-xs">Link coming soon</span>}
            {live(s) ? <div className="basis-full"><ClassChat id={s.id} live /></div> : null}
          </li>); })}</ul> : <p className="muted text-sm">No classes scheduled yet. Your trainer adds them; you&apos;ll get a reminder on the day.</p>}
      </section> : null}
      {past.length ? <section className="card"><h2 className="mb-2 font-bold text-navy">Previous classes</h2>
        <ul className="divide-y divide-line">{past.map((s) => { const c = course(s.batch_id), a = (att ?? []).find((x) => x.session_id === s.id); return (
          <li key={s.id} id={`c-${s.id}`} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div className="min-w-0"><p className="text-sm"><b className="text-navy">{when(s.starts_at)}</b> · {s.title || "Class"} · <span className="text-slate-600">{c?.title}</span></p>
              {s.notes ? <p className="text-sm text-slate-600">{s.notes}</p> : null}<Materials id={s.id} />{rateable.includes(s.id) ? <Rate id={s.id} /> : null}</div>
            <div className="flex items-center gap-3 text-sm">{s.cancelled_at ? <span className="muted">Cancelled</span> : a ? <span className={a.present ? "text-emerald-700" : "text-red-600"}>{a.present ? "Present" : "Absent"}</span> : null}
              {s.recording_url && c ? <a className="font-semibold text-brand-600 underline" href={`/portal/courses/${c.slug}/watch?v=s-${s.id}`}>Watch recording</a> : null}</div>
            {chatted.has(s.id) ? <div className="basis-full"><ClassChat id={s.id} live={false} /></div> : null}
          </li>); })}</ul></section> : null}
    </>
  );
}
