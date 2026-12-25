"use client";
import { useActionState } from "react";
import { updateProfile, changePassword } from "@/app/actions/student";
import { STATES } from "@/lib/invoices";

function Msg({ s }: { s: { ok?: string; error?: string } | null }) {
  return s?.ok ? <p role="status" className="text-sm text-emerald-700">{s.ok}</p> : s?.error ? <p role="alert" className="text-sm text-red-700">{s.error}</p> : null;
}
export type More = { date_of_birth: string | null; city: string | null; state_code: string | null; address: string | null; qualification: string | null; specialization: string | null; college: string | null; graduation_year: number | null; linkedin_url: string | null };
const QUALIFICATIONS = ["10th", "12th / Intermediate", "Diploma", "B.Tech / B.E.", "B.Sc", "B.Com", "BCA", "BBA", "B.A.", "M.Tech / M.E.", "MCA", "MBA", "M.Sc", "Other"];

export default function ProfileForm({ name, phone, email, more, next = "" }: { name: string; phone: string; email: string; more?: More; next?: string }) {
  const [s1, a1, p1] = useActionState(updateProfile, null);
  const [s2, a2, p2] = useActionState(changePassword, null);
  const v = (k: string, saved: string | number | null | undefined) => s1?.values?.[k] ?? saved ?? ""; // what they typed, after an error
  const field = (k: keyof More, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block"><span className="label">{label}</span><input data-clarity-mask="true" className="input" name={k} defaultValue={v(k, more?.[k])} {...props} /></label>);
  return (
    <div className="grid max-w-4xl gap-6 lg:grid-cols-2">
      <form action={a1} className="card space-y-4 lg:col-span-2">
        <h2 className="font-bold text-navy">Your details</h2><input type="hidden" name="next" value={next} />
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="label">Email</span><input className="input bg-mist" value={email} disabled /></label>
          <label className="block"><span className="label">Full name</span><input data-clarity-mask="true" className="input" name="full_name" defaultValue={v("full_name", name)} required maxLength={120} /></label>
          <label className="block"><span className="label">Phone / WhatsApp</span><input data-clarity-mask="true" className="input" name="phone" type="tel" defaultValue={v("phone", phone)} required maxLength={20} /></label>
          {more ? <>
            {field("date_of_birth", "Date of birth", { type: "date", max: new Date().toISOString().slice(0, 10) })}
            {field("city", "City", { maxLength: 80 })}
            <label className="block"><span className="label">State</span>
              <select key={v("state_code", more.state_code)} className="input" name="state_code" defaultValue={v("state_code", more.state_code)}><option value="">Choose…</option>
                {Object.entries(STATES).sort((a, b) => a[1].localeCompare(b[1])).map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select>
              <span className="muted mt-1 block text-xs">Shown on your GST invoice as the place of supply.</span></label>
            {field("address", "Address", { maxLength: 300 })}
          </> : null}
        </div>
        {more ? <>
          <h3 className="border-t border-line pt-4 font-semibold text-navy">Education</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block"><span className="label">Highest qualification</span>
              <select key={v("qualification", more.qualification)} className="input" name="qualification" defaultValue={v("qualification", more.qualification)}><option value="">Choose…</option>
                {[...new Set([...QUALIFICATIONS, ...(more.qualification ? [more.qualification] : [])])].map((q) => <option key={q}>{q}</option>)}</select></label>
            {field("specialization", "Branch / specialisation", { maxLength: 80, placeholder: "e.g. Computer Science" })}
            {field("college", "College / university", { maxLength: 150 })}
            {field("graduation_year", "Year of passing", { type: "number", min: 1970, max: 2040, inputMode: "numeric" })}
            {field("linkedin_url", "LinkedIn profile (optional)", { type: "url", maxLength: 200, placeholder: "https://www.linkedin.com/in/…" })}
          </div>
        </> : null}
        <Msg s={s1} /><button className="btn" disabled={p1}>{p1 ? "Saving…" : "Save details"}</button>
      </form>
      <form action={a2} className="card space-y-4">
        <h2 className="font-bold text-navy">Change password</h2>
        <label className="block"><span className="label">New password</span><input data-clarity-mask="true" className="input" name="password" type="password" minLength={8} required autoComplete="new-password" /></label>
        <label className="block"><span className="label">Confirm password</span><input className="input" name="confirm" type="password" minLength={8} required autoComplete="new-password" /></label>
        <Msg s={s2} /><button className="btn" disabled={p2}>{p2 ? "Updating…" : "Update password"}</button>
      </form>
    </div>
  );
}
