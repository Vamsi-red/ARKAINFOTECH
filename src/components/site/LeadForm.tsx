"use client";
import Turnstile from "@/components/Turnstile";
import { useActionState, useEffect } from "react";
import { requestSyllabus, type LeadState } from "@/app/actions/lead";
import { trackEvent as track } from "@/lib/analytics";

// Brochure download: details first (name, phone, email, college), then the PDF link. Saved as a lead.
export default function LeadForm({ courseId, hasSample }: { courseId: string; hasSample: boolean }) {
  const [state, action, pending] = useActionState<LeadState, FormData>(requestSyllabus, null);
  useEffect(() => {
    if (state?.ok) track("generate_lead", { form_name: "brochure", course_interest: courseId });
    else if (state && !state.ok) track("form_error", { form_name: "brochure", field: "server" });
  }, [state, courseId]);
  if (state?.ok) {
    return (
      <div className="form-msg ok-msg" role="status">
        <b>Thank you! Your brochure is ready.</b>
        <p style={{ margin: "12px 0" }}>{state.syllabus.startsWith("/brochure/")
          ? <a className="btn" href={state.syllabus} download data-track="file_download" data-track-file_name="brochure.pdf" data-track-course_interest={courseId}>⬇ Download the brochure</a>
          : <a className="btn" href={state.syllabus} target="_blank" rel="noopener" data-track="file_download" data-track-file_name="syllabus" data-track-course_interest={courseId}>Open the syllabus</a>}</p>
        {state.sample ? <p><a href={state.sample} target="_blank" rel="noopener" data-track="sample_lesson_click" data-track-course_interest={courseId}>Watch the free sample lesson</a></p> : null}
        We&apos;ve also emailed you a copy. Our team will call you to answer any questions.
      </div>
    );
  }
  const v = (state && !state.ok && state.values) || {}; // React clears the form after submit: refill what they typed
  return (
    <form action={action} key={JSON.stringify(v)} data-form-name="brochure">
      <input type="hidden" name="course_id" value={courseId} />
      <label>Name *<input data-clarity-mask="true" required name="name" defaultValue={v.name} autoComplete="name" maxLength={120} /></label>
      <label>Phone / WhatsApp *<input data-clarity-mask="true" required type="tel" name="phone" defaultValue={v.phone} autoComplete="tel" maxLength={20} /></label>
      <label>Email *<input data-clarity-mask="true" required type="email" name="email" defaultValue={v.email} autoComplete="email" maxLength={200} /></label>
      <label>College *<input data-clarity-mask="true" required name="college" defaultValue={v.college} autoComplete="organization" maxLength={160} placeholder="e.g. JNTU Hyderabad" /></label>
      <label className="hp" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      {state && !state.ok ? <p className="form-msg err-msg" role="alert">{state.error}</p> : null}
      <Turnstile reset={state} />
      <button className="btn" type="submit" disabled={pending}>{pending ? "Getting your brochure…" : hasSample ? "Download brochure + free sample lesson" : "Download brochure"}</button>
    </form>
  );
}
