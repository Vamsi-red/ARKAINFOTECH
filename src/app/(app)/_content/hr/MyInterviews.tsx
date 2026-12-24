import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { interviewFeedback } from "@/app/actions/talent";
import { addDays } from "@/lib/hr";
import { todayIST } from "@/lib/enquiry-query";
import { MODES, RATINGS, RESULTS } from "@/lib/hr";
import { Status, when } from "@/components/app/ui";

// My HR → Interviews: candidates HR asked me to interview, their resume, and the feedback form. Hidden when there are none.
export default async function MyInterviews({ me, flash }: { me: string; flash: React.ReactNode }) {
  const { data: list } = await (await createClient()).from("interviews").select("*, candidates(full_name, role, resume_path)")
    .eq("interviewer_id", me).or(`result.eq.pending,at.gte.${addDays(todayIST(), -30)}`).order("at").limit(20);
  if (!list?.length) return null;
  const files = list.map((i) => i.candidates?.resume_path).filter((x): x is string => !!x);
  const signed = files.length ? (await createAdminClient().storage.from("staff-files").createSignedUrls(files, 3600)).data ?? [] : [];
  return (
    <section id="interviews" className="card mt-6 scroll-mt-6">
      <h2 className="font-bold text-navy">Interviews</h2>
      <p className="muted text-sm">Candidates HR asked you to interview. After the interview, give your feedback here.</p>
      {flash ? <div className="mt-3">{flash}</div> : null}
      <ul className="mt-2 divide-y divide-line">{list.map((i) => {
        const cv = signed.find((f) => f.path === i.candidates?.resume_path)?.signedUrl;
        return <li key={i.id} className="py-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><p className="font-semibold text-navy">{i.candidates?.full_name} <span className="font-normal text-slate-500">· {i.candidates?.role}</span></p>
              <p className="text-sm">{i.round} · {when(i.at)} · {MODES[i.mode as keyof typeof MODES]}{cv ? <> · <a href={cv} target="_blank" rel="noopener" className="text-brand-600 underline">Resume</a></> : null}</p></div>
            <Status s={RESULTS[i.result][1]} label={RESULTS[i.result][0]} />
          </div>
          {i.result === "pending" ? <form action={interviewFeedback} className="mt-2 grid gap-2 sm:grid-cols-[10rem_14rem_1fr_auto] sm:items-end">
            <input type="hidden" name="id" value={i.id} />
            <label className="block"><span className="label">Result</span><select className="input" name="result" required defaultValue=""><option value="" disabled>Choose…</option><option value="pass">Pass</option><option value="hold">On hold</option><option value="fail">Not a fit</option></select></label>
            <label className="block"><span className="label">Rating</span><select className="input" name="rating" defaultValue="">{RATINGS.map((r, n) => <option key={n} value={n || ""}>{r || "No rating"}</option>)}</select></label>
            <label className="block"><span className="label">Feedback</span><input className="input" name="feedback" required maxLength={1000} placeholder="Strengths, gaps, would you hire them?" /></label>
            <button className="btn">Send</button>
          </form> : i.feedback ? <p className="mt-1 text-sm text-slate-600">Your feedback: “{i.feedback}”{i.rating ? ` · ${i.rating}/5` : ""}</p> : null}
        </li>;
      })}</ul>
    </section>
  );
}
