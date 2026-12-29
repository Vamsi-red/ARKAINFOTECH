import type { Metadata } from "next";
import { requirePlacement } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { meetingInput, meetingWhen } from "@/lib/work";
import { Flash, PageTitle, when } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import Uploader from "@/components/app/Uploader";
import { addPrep, cancelMock, finishMock, removePrep, scheduleMock } from "@/app/actions/placement-cell";
import { MOCK_STATUS, PREP_KINDS } from "@/lib/placements";

export const metadata: Metadata = { title: "Career prep" };
const STATUS = MOCK_STATUS;

// Placements: resources and coding challenges for students' Career page, and mock interviews (schedule, then feedback).
export default async function Prep({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requirePlacement();
  const sp = await searchParams, db = createAdminClient(); // role checked above
  const [{ data: items }, { data: courses }, { data: mocks }, { data: staff }, { data: solves }] = await Promise.all([
    db.from("career_resources").select("*, courses(title)").order("kind").order("created_at", { ascending: false }),
    db.from("courses").select("id, title").order("title"),
    db.from("mock_interviews").select("*, profiles!mock_interviews_student_id_fkey(full_name, email, phone)").order("created_at", { ascending: false }).limit(100),
    db.from("profiles").select("id, full_name, role").neq("role", "student").eq("is_demo", false).order("full_name"),
    db.from("challenge_solves").select("resource_id"),
  ]);
  const open = (mocks ?? []).filter((m) => m.status === "requested" || m.status === "scheduled"), past = (mocks ?? []).filter((m) => m.status === "done" || m.status === "cancelled");
  const person = (id: string | null) => staff?.find((p) => p.id === id)?.full_name;
  return (
    <>
      <PageTitle title="Career prep" sub="Resume and interview resources and coding challenges for students' Career page, and mock interviews." />
      <Flash ok={sp.ok} error={sp.error} />
      <section id="mock" className="card mb-6 scroll-mt-6 p-0">
        <h2 className="px-5 pt-5 font-bold text-navy">Mock interviews to arrange ({open.length})</h2>
        <p className="muted px-5 text-sm">Pick a time (India time), a link or room and an interviewer: the student and the interviewer get a bell and an email. After it, record the feedback here.</p>
        {open.length ? <ul className="mt-2 divide-y divide-line">{open.map((m) => (
          <li key={m.id} id={`mock-${m.id}`} className="scroll-mt-6 px-5 py-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2"><p><b className="text-navy">{m.profiles?.full_name || m.profiles?.email}</b>{m.profiles?.phone ? ` · ${m.profiles.phone}` : ""} · {m.topic} <span className={`pill ${STATUS[m.status][1]}`}>{STATUS[m.status][0]}</span></p>
              <span className="muted text-xs">asked {when(m.created_at)}</span></div>
            {m.note ? <p className="mt-1 text-slate-600">Times that suit them: {m.note}</p> : null}
            {m.at ? <p className="mt-1">Booked: <b>{meetingWhen(m.at)}</b>{m.place ? ` · ${m.place}` : ""}{m.interviewer_id ? ` · with ${person(m.interviewer_id) ?? "someone"}` : ""}</p> : null}
            <form action={scheduleMock} className="mt-2 flex flex-wrap items-end gap-2"><input type="hidden" name="id" value={m.id} />
              <label><span className="label">When</span><input className="input !w-auto" type="datetime-local" name="at" required defaultValue={m.at ? meetingInput(m.at) : ""} /></label>
              <label className="min-w-48 flex-1"><span className="label">Link or room</span><input className="input" name="place" maxLength={500} defaultValue={m.place ?? ""} placeholder="https://meet.google.com/…" /></label>
              <label><span className="label">Interviewer</span><select className="input !w-auto" name="interviewer_id" defaultValue={m.interviewer_id ?? ""}><option value="">Not decided</option>{staff?.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label>
              <button className="btn-ghost !py-2">{m.status === "scheduled" ? "Change" : "Schedule"}</button></form>
            {m.status === "scheduled" ? <form action={finishMock} className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end"><input type="hidden" name="id" value={m.id} />
              <label><span className="label">Feedback for the student</span><textarea className="input min-h-16" name="feedback" required maxLength={4000} placeholder="What went well, what to work on" /></label>
              <label><span className="label">Rating</span><select className="input !w-auto" name="rating" defaultValue="3">{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}/5</option>)}</select></label>
              <button className="btn !py-2">Save feedback</button></form> : null}
            <form action={cancelMock} className="mt-2"><input type="hidden" name="id" value={m.id} /><input type="hidden" name="from" value="prep" /><Confirm message="Cancel this mock interview? The student is told." className="text-xs text-red-600 underline">Cancel it</Confirm></form>
          </li>))}</ul> : <p className="muted px-5 pb-5 pt-2 text-sm">No requests waiting. Students ask from their Career page.</p>}
        {past.length ? <details className="border-t border-line px-5 py-3"><summary className="cursor-pointer text-sm font-semibold text-navy">Earlier mock interviews ({past.length})</summary>
          <ul className="mt-2 divide-y divide-line text-sm">{past.map((m) => <li key={m.id} className="py-2"><b>{m.profiles?.full_name || m.profiles?.email}</b> · {m.topic} · <span className={`pill ${STATUS[m.status][1]}`}>{STATUS[m.status][0]}</span>
            {m.at ? <span className="muted"> · {meetingWhen(m.at)}</span> : null}{m.rating ? <span> · {m.rating}/5</span> : null}{m.feedback ? <p className="mt-1 whitespace-pre-line text-slate-600">{m.feedback}</p> : null}</li>)}</ul></details> : null}
      </section>
      <div id="resources" className="grid scroll-mt-6 gap-6 xl:grid-cols-[1.5fr_1fr]">
        <section className="card"><h2 className="mb-2 font-bold text-navy">Resources and challenges ({items?.length ?? 0})</h2>
          {items?.length ? <ul className="divide-y divide-line text-sm">{items.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-3 py-2.5"><div className="min-w-0"><p className="font-semibold text-navy">{r.title}</p>
              <p className="muted text-xs">{PREP_KINDS[r.kind as keyof typeof PREP_KINDS]} · {r.courses?.title ?? "All students"}{r.kind === "challenge" ? ` · solved by ${(solves ?? []).filter((x) => x.resource_id === r.id).length}` : ""}</p>
              {r.url ? <a className="break-all text-xs text-brand-600 underline" href={r.url} target="_blank" rel="noopener noreferrer">{r.url}</a> : null}{r.body ? <p className="line-clamp-2 text-xs text-slate-600">{r.body}</p> : null}</div>
              <form action={removePrep}><input type="hidden" name="id" value={r.id} /><Confirm message="Remove this for all students?" className="text-xs text-red-600 underline">Remove</Confirm></form></li>))}</ul>
            : <p className="muted text-sm">Nothing yet. Add resume tips, interview questions and coding challenges; students see them on their Career page.</p>}
        </section>
        <form action={addPrep} className="card h-fit space-y-3">
          <h2 className="font-bold text-navy">Add</h2>
          <label className="block"><span className="label">What is it?</span><select className="input" name="kind" defaultValue="interview">{Object.entries(PREP_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="block"><span className="label">Title</span><input className="input" name="title" required minLength={3} maxLength={160} placeholder="e.g. 50 Linux interview questions" /></label>
          <Uploader bucket="public-media" folder="prep" name="url" accept="application/pdf,image/png,image/jpeg,image/webp" label="File from your computer (PDF or image), or paste a link: a doc, video, HackerRank problem" link />
          <label className="block"><span className="label">Or text</span><textarea className="input min-h-20" name="body" maxLength={4000} placeholder="Tips, the problem statement…" /></label>
          <label className="block"><span className="label">For</span><select className="input" name="course_id" defaultValue=""><option value="">All students</option>{courses?.map((c) => <option key={c.id} value={c.id}>{c.title} students</option>)}</select></label>
          <button className="btn">Add</button>
        </form>
      </div>
    </>
  );
}
