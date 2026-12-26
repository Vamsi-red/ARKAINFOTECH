import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { lessonsOf } from "@/lib/lessons";
import { accessOpen } from "@/lib/lms-core";
import { todayIST } from "@/lib/enquiry-query";
import { niceDay } from "@/lib/hr";
import { PageTitle } from "@/components/app/ui";
import { reviewCard } from "@/app/actions/revision";

export const metadata: Metadata = { title: "Revise" };

// Revision mode: the course's flashcards that are due (new ones first, then the longest since seen), one at a time,
// and the lessons' key points by module.
export default async function Revise({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string; m?: string; all?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const { profile } = await requireStudent(`/portal/courses/${slug}/revise`);
  const sb = await createClient(), today = todayIST();
  const { data: course } = await sb.from("courses").select("id, title").eq("slug", slug).maybeSingle();
  if (!course) notFound();
  const { data: e } = await sb.from("enrolments").select("batch_id, access_until").eq("course_id", course.id).eq("student_id", profile.id).eq("status", "active").maybeSingle();
  if (!e) notFound();
  if (!accessOpen(e.access_until, today)) redirect(`/portal/courses/${slug}`);
  const here = `/portal/courses/${slug}/revise`, points = sp.tab === "points";
  const tabs = (
    <nav className="mb-5 flex gap-2 text-sm" aria-label="Revision">{[["Flashcards", here, !points], ["Key points", `${here}?tab=points`, points]].map(([l, h, on]) => (
      <a key={l as string} href={h as string} aria-current={on ? "page" : undefined} className={`rounded-full px-4 py-1.5 font-semibold ${on ? "bg-navy text-white" : "bg-white text-navy ring-1 ring-line"}`}>{l}</a>))}</nav>);
  const head = <PageTitle title={`Revise: ${course.title}`} sub={<a className="underline" href={`/portal/courses/${slug}`}>← Back to the course</a>} />;

  if (points) {
    const { groups } = await lessonsOf(sb, course.id, e.batch_id);
    const withPoints = groups.map((g) => ({ ...g, lessons: g.lessons.filter((l) => l.summary) })).filter((g) => g.lessons.length);
    return (<>{head}{tabs}
      {withPoints.length ? <div className="space-y-6">{withPoints.map((g) => (
        <section key={g.name} className="card"><h2 className="font-bold text-navy">{g.name}</h2>
          <ul className="mt-3 space-y-4">{g.lessons.map((l) => <li key={l.key}><a className="font-semibold text-brand-600 underline" href={`/portal/courses/${slug}/watch?v=${l.key}`}>{l.title}</a>
            <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{l.summary}</p></li>)}</ul></section>))}</div>
        : <p className="card muted text-sm">No key points yet. Your trainer adds them to lessons; they show under each video too.</p>}</>);
  }

  const [{ data: cards }, { data: mine }] = await Promise.all([
    sb.from("flashcards").select("id, module, front, back").eq("course_id", course.id).order("created_at"),
    sb.from("flashcard_reviews").select("card_id, box, due_on, reviewed_at").eq("student_id", profile.id),
  ]);
  const seen = new Map((mine ?? []).map((r) => [r.card_id, r])), modules = [...new Set((cards ?? []).map((c) => c.module).filter((m): m is string => !!m))];
  const inModule = (cards ?? []).filter((c) => !sp.m || c.module === sp.m), all = sp.all === "1";
  const queue = inModule.filter((c) => all || !seen.get(c.id) || seen.get(c.id)!.due_on <= today)
    .sort((a, b) => (seen.get(a.id)?.reviewed_at ?? "").localeCompare(seen.get(b.id)?.reviewed_at ?? ""));
  const learnt = inModule.filter((c) => (seen.get(c.id)?.box ?? 0) >= 4).length, card = queue[0], r = card ? seen.get(card.id) : undefined;
  const nextDue = inModule.map((c) => seen.get(c.id)?.due_on).filter((d): d is string => !!d && d > today).sort()[0];
  const link = (q: Record<string, string>) => { const s = new URLSearchParams(q).toString(); return s ? `${here}?${s}` : here; };
  return (<>{head}{tabs}
    {modules.length ? <div className="mb-4 flex flex-wrap gap-2 text-xs">{[["All modules", ""], ...modules.map((m) => [m, m])].map(([l, v]) => (
      <a key={v} href={link({ ...(v ? { m: v } : {}), ...(all ? { all: "1" } : {}) })} className={`rounded-full px-3 py-1 ring-1 ${(sp.m ?? "") === v ? "bg-sky-50 font-semibold text-navy ring-sky-200" : "ring-line text-slate-600"}`}>{l}</a>))}</div> : null}
    <p className="muted mb-3 text-sm">{inModule.length} card{inModule.length === 1 ? "" : "s"} · {all ? `practising all` : `${queue.length} due`} · {learnt} learnt</p>
    {!cards?.length ? <p className="card muted text-sm">No flashcards for this course yet. Your trainer adds them; check back soon.</p>
      : card ? (
        <div className="card mx-auto max-w-xl text-center">
          <p className="muted text-xs">{card.module ?? course.title}{r ? ` · box ${r.box} of 5` : " · new"}</p>
          <p className="mt-4 text-xl font-bold text-navy">{card.front}</p>
          <details className="group mt-6"><summary className="btn-ghost mx-auto w-fit cursor-pointer list-none group-open:hidden">Show answer</summary>
            <p className="mt-5 whitespace-pre-line rounded-xl bg-mist p-4 text-left text-slate-800">{card.back}</p>
            <div className="mt-5 grid grid-cols-2 gap-3">{[["0", "Again", "btn-ghost"], ["1", "Got it ✓", "btn"]].map(([v, l, cls]) => (
              <form key={v} action={reviewCard}><input type="hidden" name="id" value={card.id} /><input type="hidden" name="slug" value={slug} /><input type="hidden" name="got" value={v} />
                {sp.m ? <input type="hidden" name="m" value={sp.m} /> : null}{all ? <input type="hidden" name="all" value="1" /> : null}<button className={`${cls} w-full`}>{l}</button></form>))}</div>
            <p className="muted mt-3 text-xs">Got it: it comes back in a few days, then less often. Again: you&apos;ll see it again in this session.</p></details>
        </div>)
      : <div className="card mx-auto max-w-xl text-center"><p className="text-3xl">🎉</p><p className="mt-2 font-bold text-navy">All caught up</p>
          <p className="muted mt-1 text-sm">{nextDue ? `The next cards are due on ${niceDay(nextDue)}.` : "Nothing due."}</p>
          <p className="mt-4 flex flex-wrap justify-center gap-3"><a className="btn-ghost" href={link({ ...(sp.m ? { m: sp.m } : {}), all: "1" })}>Practise all cards anyway</a><a className="btn-ghost" href={`${here}?tab=points`}>Read the key points</a></p></div>}
  </>);
}
