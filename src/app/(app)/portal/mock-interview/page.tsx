import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { meetingWhen } from "@/lib/work";
import { cancelMock, requestMock } from "@/app/actions/placement-cell";
import { MOCK_STATUS } from "@/lib/placements";
import { AI_PER_DAY } from "@/lib/gemini";
import { QUESTIONS } from "@/lib/interview";
import { Flash, PageTitle, day } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import AiInterview from "@/components/app/AiInterview";
import { resumeFor, resumeText } from "@/lib/resume";

export const metadata: Metadata = { title: "Mock interview" };

// Practise any time with Kiran, the AI interviewer (a spoken interview on the role, job post and resume, with a report),
// or ask for a mock interview with the Placements team (feedback and a rating after).
export default async function MockInterview({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { user, profile } = await requireStudent("/portal/mock-interview");
  const sp = await searchParams;
  const { data: mocks } = await (await createClient()).from("mock_interviews").select("id, topic, note, status, at, place, feedback, rating, created_at").eq("student_id", user.id).order("created_at", { ascending: false });
  const openMock = (mocks ?? []).find((m) => m.status === "requested" || m.status === "scheduled");
  return (
    <>
      <PageTitle title="Mock interview" sub="Practise before the real thing: with the AI any time, or with someone from our team." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="space-y-6">
        <div><AiInterview uid={user.id} resume={resumeText(await resumeFor(user.id))} name={profile.full_name?.split(" ")[0] || "You"} /><p className="muted mt-2 text-xs">Each of Kiran&apos;s questions and the report count toward your {AI_PER_DAY} AI answers a day ({QUESTIONS + 2} for a full interview). Your interview stays in this browser. Spoken answers go to Google&apos;s AI only to be written down; Arka doesn&apos;t keep the recordings.</p></div>
        <section id="mock" className="card scroll-mt-6">
          <h2 className="font-bold text-navy">With our team</h2>
          <p className="muted text-sm">Practise with someone from our team before the real thing. You get feedback and a rating after.</p>
          {(mocks ?? []).length ? <ul className="mt-3 divide-y divide-line text-sm">{mocks!.map((m) => (
            <li key={m.id} className="py-3"><p><b className="text-navy">{m.topic}</b> <span className={`pill ${MOCK_STATUS[m.status][1]}`}>{MOCK_STATUS[m.status][0]}</span></p>
              {m.status === "requested" ? <p className="muted text-xs">Asked {day(m.created_at)}. The Placements team will pick a time and let you know.</p> : null}
              {m.at && m.status !== "cancelled" ? <p className="mt-1">{meetingWhen(m.at)} (IST){m.place ? <> · {/^https?:\/\//.test(m.place) ? <a className="text-brand-600 underline" href={m.place} target="_blank" rel="noopener noreferrer">Join link</a> : m.place}</> : null}</p> : null}
              {m.status === "done" ? <div className="mt-2 rounded-lg bg-mist p-3"><p className="font-semibold">Rating: {m.rating}/5</p>{m.feedback ? <p className="mt-1 whitespace-pre-line text-slate-700">{m.feedback}</p> : null}</div> : null}
              {m.status === "requested" || m.status === "scheduled" ? <form action={cancelMock} className="mt-1"><input type="hidden" name="id" value={m.id} /><Confirm message="Cancel this mock interview?" className="text-xs text-red-600 underline">Cancel</Confirm></form> : null}
            </li>))}</ul> : null}
          {!openMock ? <form action={requestMock} className="mt-3 grid gap-2 border-t border-line pt-3 sm:grid-cols-2">
            <label className="block"><span className="label">What to practise</span><input className="input" name="topic" required minLength={3} maxLength={200} placeholder="e.g. DevOps fresher interview: Linux, Docker, CI/CD" /></label>
            <label className="block"><span className="label">Times that suit you (optional)</span><input className="input" name="note" maxLength={1000} placeholder="e.g. weekday evenings after 6, or Saturday morning" /></label>
            <div><button className="btn">Ask for a mock interview</button></div></form> : null}
        </section>
      </div>
    </>
  );
}
