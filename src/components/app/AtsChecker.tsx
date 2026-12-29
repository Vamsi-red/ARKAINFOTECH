"use client";
import { useMemo, useState, useTransition } from "react";
import { scoreResume } from "@/lib/ats";
import { atsFeedback } from "@/app/actions/ai";
import { AiText, OFFLINE } from "./MentorChat";
import { ResumeUpload } from "./AiInterview";

// Paste a resume (and a job description): the score updates as you type, in the browser. AI feedback is a button away.
export default function AtsChecker({ initialResume = "", uid }: { initialResume?: string; uid: string }) {
  const [resume, setResume] = useState(initialResume), [job, setJob] = useState("");
  const [ai, setAi] = useState(""), [error, setError] = useState(""), [pending, start] = useTransition();
  const r = useMemo(() => (resume.trim().length > 80 ? scoreResume(resume, job) : null), [resume, job]);
  const tone = (got: number, max: number) => (got / max >= 0.8 ? "bg-emerald-500" : got / max >= 0.5 ? "bg-amber-500" : "bg-red-500");
  const askAi = () => start(async () => { setError(""); const x = await atsFeedback(resume, job).catch(() => ({ error: OFFLINE })); if ("text" in x) setAi(x.text); else setError(x.error); });
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <div className="space-y-4">
        <div className="card space-y-3"><ResumeUpload uid={uid} onText={(t) => { setResume(t); setAi(""); }} />
        <label className="block"><span className="label">Your resume</span>
          <textarea className="input min-h-72 font-mono text-[13px]" value={resume} onChange={(e) => { setResume(e.target.value); setAi(""); }} maxLength={15000} placeholder="Upload your resume above, or open it, select all (Ctrl+A), copy and paste it here." /></label></div>
        <label className="card block"><span className="label">Job description (optional, for a better match)</span>
          <textarea className="input min-h-40 text-[13px]" value={job} onChange={(e) => { setJob(e.target.value); setAi(""); }} maxLength={8000} placeholder="Paste the job post you want to apply for." /></label>
      </div>
      <div className="space-y-4 xl:sticky xl:top-6">
        {!r ? <div className="card text-center text-sm text-slate-500">Paste your resume to see your score.</div> : <>
          <section className="card">
            <div className="flex items-center gap-4">
              <p className={`grid size-20 shrink-0 place-items-center rounded-full text-2xl font-bold text-white ${tone(r.score, 100)}`} aria-label={`Score ${r.score} out of 100`}>{r.score}</p>
              <div><p className="font-bold text-navy">{r.score >= 80 ? "Ready to send" : r.score >= 60 ? "Good, with a few fixes" : "Needs work before you apply"}</p><p className="muted text-sm">Out of 100{job.trim() ? ", against this job" : ". Add a job description to match it to an opening"}.</p></div>
            </div>
            <ul className="mt-4 space-y-3">{r.checks.map((c) => (
              <li key={c.label} className="text-sm"><div className="flex justify-between gap-2"><b className="text-ink">{c.label}</b><span className="text-slate-500">{c.got}/{c.max}</span></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className={`h-full ${tone(c.got, c.max)}`} style={{ width: `${(c.got / c.max) * 100}%` }} /></div>
                <p className="mt-1 text-slate-600">{c.tip}</p></li>))}</ul>
          </section>
          {r.missing.length || r.found.length ? <section className="card text-sm">
            {r.missing.length ? <><h2 className="font-bold text-navy">Missing from your resume</h2><ul className="mt-2 flex flex-wrap gap-1.5">{r.missing.map((k) => <li key={k} className="pill bg-red-50 text-red-700">{k}</li>)}</ul></> : null}
            {r.found.length ? <><h2 className={`font-bold text-navy${r.missing.length ? " mt-4" : ""}`}>Found</h2><ul className="mt-2 flex flex-wrap gap-1.5">{r.found.map((k) => <li key={k} className="pill bg-emerald-50 text-emerald-700">{k}</li>)}</ul></> : null}
          </section> : null}
          <section className="card text-sm">
            <h2 className="font-bold text-navy">AI feedback</h2>
            {ai ? <div className="mt-2"><AiText text={ai} /></div> : <>
              <p className="muted mt-1">Get a recruiter-style review with line-by-line rewrites. Uses one of your daily AI answers.</p>
              <button type="button" className="btn mt-3" onClick={askAi} disabled={pending || resume.trim().length < 200}>{pending ? "Reading your resume…" : "Get AI feedback"}</button></>}
            {error ? <p className="mt-2 text-red-600" role="alert">{error}</p> : null}
          </section>
        </>}
      </div>
    </div>
  );
}
