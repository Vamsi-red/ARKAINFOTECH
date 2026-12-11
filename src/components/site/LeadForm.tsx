"use client";
import Turnstile from "@/components/Turnstile";
import { useActionState, useEffect } from "react";
import { requestSyllabus, type LeadState } from "@/app/actions/lead";
import { track } from "@/components/Analytics";

export default function LeadForm({ courseId, hasSample }: { courseId: string; hasSample: boolean }) {
  const [state, action, pending] = useActionState<LeadState, FormData>(requestSyllabus, null);
  useEffect(() => { if (state?.ok) track("generate_lead", { lead_type: "syllabus" }); }, [state]);
  if (state?.ok) {
    return (
      <div className="form-msg ok-msg" role="status">
        <b>Here you go!</b> <a href={state.syllabus} target="_blank" rel="noopener">Open the full syllabus</a>
        {state.sample ? <> · <a href={state.sample} target="_blank" rel="noopener">Watch the free sample lesson</a></> : null}. Our team will call you to answer any questions.
      </div>
    );
  }
  return (
    <form action={action}>
      <input type="hidden" name="course_id" value={courseId} />
      <label>Name *<input required name="name" autoComplete="name" maxLength={120} /></label>
      <label>Phone / WhatsApp *<input required type="tel" name="phone" autoComplete="tel" maxLength={20} /></label>
      <label className="full">Email (we&apos;ll send you a copy)<input type="email" name="email" autoComplete="email" maxLength={200} /></label>
      <label className="hp" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      {state && !state.ok ? <p className="form-msg err-msg" role="alert">{state.error}</p> : null}
      <Turnstile reset={state} />
      <button className="btn" type="submit" disabled={pending}>{pending ? "Sending…" : hasSample ? "Get syllabus + free sample lesson" : "Get the free syllabus"}</button>
    </form>
  );
}
