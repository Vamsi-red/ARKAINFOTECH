"use client";
import Turnstile from "@/components/Turnstile";
import { useActionState, useEffect } from "react";
import { submitEnquiry, type EnquiryState } from "@/app/actions/enquiry";
import { track } from "@/components/Analytics";

export default function EnquiryForm({ courses, defaultCourse, whatsapp }: { courses: { id: string; label: string }[]; defaultCourse?: string; whatsapp: string }) {
  const [state, action, pending] = useActionState<EnquiryState, FormData>(submitEnquiry, null);
  useEffect(() => { if (state?.ok) track("generate_lead", { course: state.courseLabel || "general" }); }, [state]);

  if (state?.ok) {
    const text = `Hi Arka Infotech, I just sent an enquiry${state.courseLabel ? ` about ${state.courseLabel}` : ""}. Name: ${state.name ?? ""}`;
    return (
      <div className="form-msg ok-msg" role="status">
        <b>Thanks — we have your enquiry.</b> Our team will contact you soon. Want a faster reply?{" "}
        <a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener">Message us on WhatsApp</a>.
      </div>
    );
  }
  const v = state?.values ?? {}; // React clears the form after submit: refill what they typed
  return (
    <form action={action} key={JSON.stringify(v)}>
      <label className="full">Name *<input required name="name" defaultValue={v.name} autoComplete="name" maxLength={120} /></label>
      <label className="full">Phone / WhatsApp *<input required type="tel" name="phone" defaultValue={v.phone} autoComplete="tel" maxLength={20} /></label>
      <label className="full">Email<input type="email" name="email" defaultValue={v.email} autoComplete="email" maxLength={200} /></label>
      <label className="full">Course *<select required name="course_id" defaultValue={v.course_id ?? defaultCourse ?? ""}>
        <option value="">Please select</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
      <label className="full">Message (optional)<textarea name="message" defaultValue={v.message} maxLength={2000} /></label>
      <label className="hp" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      <Turnstile reset={state} />
      {state?.error ? <p className="form-msg err-msg" role="alert">{state.error}</p> : null}
      <button className="btn" type="submit" disabled={pending}>{pending ? "Sending…" : "Send enquiry"}</button>
    </form>
  );
}
