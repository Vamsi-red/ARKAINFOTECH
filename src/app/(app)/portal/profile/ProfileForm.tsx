"use client";
import { useActionState } from "react";
import { updateProfile, changePassword } from "@/app/actions/student";

function Msg({ s }: { s: { ok?: string; error?: string } | null }) {
  return s?.ok ? <p role="status" className="text-sm text-emerald-700">{s.ok}</p> : s?.error ? <p role="alert" className="text-sm text-red-700">{s.error}</p> : null;
}

export default function ProfileForm({ name, phone, email, next = "" }: { name: string; phone: string; email: string; next?: string }) {
  const [s1, a1, p1] = useActionState(updateProfile, null);
  const [s2, a2, p2] = useActionState(changePassword, null);
  return (
    <div className="grid max-w-4xl gap-6 lg:grid-cols-2">
      <form action={a1} className="card space-y-4">
        <h2 className="font-bold text-navy">Your details</h2><input type="hidden" name="next" value={next} />
        <label className="block"><span className="label">Email</span><input className="input bg-mist" value={email} disabled /></label>
        <label className="block"><span className="label">Full name</span><input data-clarity-mask="true" className="input" name="full_name" defaultValue={name} required maxLength={120} /></label>
        <label className="block"><span className="label">Phone / WhatsApp</span><input data-clarity-mask="true" className="input" name="phone" type="tel" defaultValue={phone} required maxLength={20} /></label>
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
