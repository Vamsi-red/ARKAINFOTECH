import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { batchBoard } from "@/lib/learning";
import { accessOpen } from "@/lib/lms-core";
import { todayIST } from "@/lib/enquiry-query";
import { setLeaderboard } from "@/app/actions/student";
import { Empty, Flash, PageTitle } from "@/components/app/ui";

export const metadata: Metadata = { title: "Leaderboard" };
const weekAgo = () => new Date(Date.now() - 7 * 864e5).toISOString();

export default async function Leaderboard({ searchParams }: { searchParams: Promise<{ view?: string; ok?: string }> }) {
  const { profile } = await requireStudent("/portal/leaderboard");
  const sp = await searchParams, week = sp.view !== "all", today = todayIST();
  const { data: en } = await (await createClient()).from("enrolments").select("batch_id, course_id, access_until, courses(title), batches(name)")
    .eq("student_id", profile.id).eq("status", "active").not("batch_id", "is", null);
  const boards = await Promise.all((en ?? []).filter((e) => accessOpen(e.access_until, today))
    .map(async (e) => ({ e, b: await batchBoard(e.batch_id!, e.course_id, profile.id, { since: week ? weekAgo() : undefined, limit: 20 }) })));
  const hidden = boards.some(({ b }) => b?.hidden);
  return (
    <>
      <PageTitle title="Leaderboard" sub="How you're doing against your batch. Points come from learning, classes, assignments, tests and coding practice." />
      <Flash ok={sp.ok} />
      <nav className="mb-4 flex gap-2" aria-label="Period">{([["week", "Last 7 days"], ["all", "All time"]] as const).map(([k, label]) => (
        <a key={k} href={k === "week" ? "?" : "?view=all"} aria-current={(k === "week") === week ? "page" : undefined}
          className={`rounded-lg px-3 py-2 text-sm font-semibold ${(k === "week") === week ? "bg-brand text-white" : "text-slate-600 ring-1 ring-line hover:bg-mist"}`}>{label}</a>))}</nav>
      <div className="grid items-start gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          {boards.length ? boards.map(({ e, b }) => (
            <section key={e.batch_id} className="card">
              <h2 className="font-bold text-navy">{e.courses?.title}</h2>
              <p className="muted text-sm">{e.batches?.name}</p>
              {!b || b.of < 2 ? <p className="mt-3 text-sm text-slate-600">You&apos;re the only one in this batch so far.</p> : <>
                <p className="mt-3 rounded-lg bg-mist px-3 py-2 text-sm">You&apos;re <b className="text-navy">#{b.rank}</b> of {b.of} with <b className="text-navy">{b.points}</b> point{b.points === 1 ? "" : "s"}{week ? " in the last 7 days" : ""}.</p>
                {b.top.every((r) => !r.points) ? <p className="mt-3 text-sm text-slate-600">No points yet{week ? " this week" : ""}. Watch a lesson or hand in work to get on the board.</p> : (
                  <ol className="mt-3 divide-y divide-line text-sm">{b.top.map((r) => (
                    <li key={`${r.rank}-${r.name}`} className={`flex items-center justify-between gap-3 px-2 py-2 ${r.me ? "rounded-md bg-sky-50 font-semibold text-navy" : ""}`}>
                      <span className="flex items-center gap-3"><span className={`w-7 text-right tabular-nums ${r.rank <= 3 ? "font-bold text-brand-600" : "text-slate-500"}`}>#{r.rank}</span>{r.name}</span>
                      <span className="tabular-nums">{r.points}</span></li>))}</ol>)}
                {b.rank > b.top.length && !b.top.some((r) => r.me) ? <p className="muted mt-2 text-xs">You&apos;re further down the list: #{b.rank}.</p> : null}
              </>}
            </section>)) : <Empty>The leaderboard shows once you&apos;re in a batch. <a className="font-semibold text-brand-600 underline" href="/portal/courses">My courses</a></Empty>}
        </div>
        <div className="space-y-6 xl:sticky xl:top-6">
          <section className="card text-sm"><h2 className="mb-2 font-bold text-navy">How points work</h2>
            <ul className="space-y-1.5 text-slate-700">
              <li><b>10</b> for each lesson you watch</li><li><b>10</b> for each class you attend</li>
              <li><b>50</b> for each assignment or project approved</li><li>Your <b>score %</b> on each test (best attempt)</li>
              <li><b>10, 20 or 30</b> for each coding problem you solve (easy, medium, hard)</li></ul>
            <p className="muted mt-3 text-xs">Last 7 days counts only what you did this past week, so everyone can climb.</p>
          </section>
          {boards.length ? <section className="card text-sm"><h2 className="mb-2 font-bold text-navy">Privacy</h2>
            <p className="text-slate-600">Others see your first name and last initial. {hidden ? "Right now you're hidden: you still see your own place." : ""}</p>
            <form action={setLeaderboard} className="mt-3"><input type="hidden" name="hide" value={hidden ? "0" : "1"} /><input type="hidden" name="back" value="/portal/leaderboard" />
              <button className="btn-ghost">{hidden ? "Show me on the leaderboard" : "Keep me off the leaderboard"}</button></form>
          </section> : null}
        </div>
      </div>
    </>
  );
}
