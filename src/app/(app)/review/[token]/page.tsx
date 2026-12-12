import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { readSigned } from "@/lib/signed";
import { getContent } from "@/lib/content";
import { submitReview } from "@/app/actions/reviews";
import Stars from "./Stars";

export const metadata: Metadata = { title: "Share your experience", robots: { index: false } };

// Opened from the link in a student's certificate email or a WhatsApp message. No login needed.
export default async function Review({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string; done?: string }> }) {
  const token = decodeURIComponent((await params).token), sp = await searchParams;
  const id = readSigned("review", token);
  if (!id) notFound();
  const db = createAdminClient();
  const { data: e } = await db.from("enrolments").select("student_id, course_id, profiles(full_name), courses(title)").eq("id", id).eq("status", "active").maybeSingle();
  if (!e) notFound();
  const { data: mine } = await db.from("testimonials").select("rating, quote, role, consent").eq("student_id", e.student_id).eq("course_id", e.course_id).maybeSingle();
  const { contact } = await getContent();
  const done = Number(sp.done);
  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <img src="/assets/arka-logo.png" alt="ARKA" className="mb-6 h-8 w-auto" />
      {done ? (
        <div className="card text-center">
          <p className="text-4xl">🙏</p><h1 className="h1 mt-2">Thank you!</h1>
          <p className="muted mt-2">Your review helps the next student decide. The Arka team will look at it shortly.</p>
          {done >= 4 && contact.google_review_url ? (
            <div className="mt-6 rounded-xl bg-mist p-5"><p className="font-semibold text-navy">Would you post it on Google too?</p>
              <p className="muted mb-3 text-sm">It takes 30 seconds. You can paste the same words.</p>
              <a className="btn" href={contact.google_review_url} target="_blank" rel="noopener">Review Arka on Google</a></div>
          ) : null}
        </div>
      ) : (
        <form action={submitReview} className="card space-y-4">
          <input type="hidden" name="token" value={token} />
          <div><h1 className="h1">How was {e.courses?.title}?</h1><p className="muted mt-1">Hi {e.profiles?.full_name?.split(" ")[0] || "there"}, a couple of lines about your experience would mean a lot.</p></div>
          {sp.error ? <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{sp.error}</p> : null}
          <fieldset><legend className="label">Your rating</legend>
            <Stars initial={mine?.rating} />
          </fieldset>
          <label className="block"><span className="label">Your review</span><textarea className="input min-h-32" name="quote" required minLength={20} maxLength={1000} defaultValue={mine?.quote} placeholder="What did you learn? How were the trainers and projects? Did it help your career?" /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="label">Name to show</span><input className="input" name="name" required maxLength={120} defaultValue={e.profiles?.full_name ?? ""} /></label>
            <label className="block"><span className="label">About you (optional)</span><input className="input" name="role" maxLength={120} defaultValue={mine?.role ?? ""} placeholder="e.g. B.Tech, CBIT · now DevOps intern" /></label>
          </div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent" defaultChecked={mine?.consent ?? true} className="mt-1" /> Arka Infotech may show my review, name and batch on its website.</label>
          <button className="btn w-full">Send review</button>
        </form>
      )}
    </div>
  );
}
