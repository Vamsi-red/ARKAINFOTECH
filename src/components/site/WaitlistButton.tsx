"use client";
import { useActionState, useRef } from "react";
import { submitEnquiry, type EnquiryState } from "@/app/actions/enquiry";
import Turnstile from "@/components/Turnstile";

// "Batch full": take name + phone; they're told first when the next batch opens.
export default function WaitlistButton({ courseId, batchName }: { courseId: string; batchName: string }) {
  const [state, action, pending] = useActionState<EnquiryState, FormData>(submitEnquiry, null);
  const dlg = useRef<HTMLDialogElement>(null);
  const v = state?.values ?? {};
  return (
    <>
      <button type="button" className="link" onClick={() => dlg.current?.showModal()}>Join the waitlist</button>
      <dialog ref={dlg} className="brochure-dlg" aria-label="Join the waitlist" onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
        <div className="brochure-box">
          <button type="button" className="brochure-x" aria-label="Close" onClick={() => dlg.current?.close()}>✕</button>
          <p className="eyebrow">Waitlist</p><h3>{batchName} is full</h3>
          {state?.ok ? <p className="form-msg ok-msg" role="status"><b>You&apos;re on the list.</b> We&apos;ll message you as soon as the next batch opens or a seat frees up.</p> : (
            <form action={action} key={JSON.stringify(v)} data-form-name="waitlist">
              <input type="hidden" name="course_id" value={courseId} /><input type="hidden" name="source" value="waitlist" />
              <input type="hidden" name="message" value={`Waitlist: ${batchName} was full`} />
              <label>Name *<input data-clarity-mask="true" required name="name" autoComplete="name" maxLength={120} defaultValue={v.name} /></label>
              <label>Phone / WhatsApp *<input data-clarity-mask="true" required type="tel" name="phone" autoComplete="tel" maxLength={20} defaultValue={v.phone} /></label>
              <label className="full">Email<input data-clarity-mask="true" type="email" name="email" autoComplete="email" maxLength={200} defaultValue={v.email} /></label>
              <label className="hp" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
              {state?.error ? <p className="form-msg err-msg" role="alert">{state.error}</p> : null}
              <Turnstile reset={state} />
              <button className="btn" disabled={pending}>{pending ? "Saving…" : "Tell me when there's a seat"}</button>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}
