"use client";
import { useActionState } from "react";
import type { FormState } from "@/app/actions/auth";
import { track } from "@/components/Analytics";
import Turnstile from "@/components/Turnstile";

type Field = { name: string; label: string; type?: string; autoComplete?: string; required?: boolean; minLength?: number };

export default function AuthForm({ action, fields, submit, hidden, event, human }: {
  action: (p: FormState, f: FormData) => Promise<FormState>; fields: Field[]; submit: string; hidden?: Record<string, string>; event?: string; human?: boolean;
}) {
  const [state, run, pending] = useActionState(action, null);
  if (state?.ok) return <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{state.ok}</p>;
  return (
    <form action={(f) => { if (event === "sign_up") track("sign_up"); return run(f); }} className="space-y-4">
      {Object.entries(hidden ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {fields.map((f) => (
        <label key={f.name} className="block"><span className="label">{f.label}</span>
          <input className="input" name={f.name} type={f.type ?? "text"} autoComplete={f.autoComplete} required={f.required ?? true} minLength={f.minLength} /></label>
      ))}
      {human ? <Turnstile reset={state} /> : null}
      {state?.error ? <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{state.error}</p> : null}
      <button className="btn w-full" disabled={pending}>{pending ? "Please wait…" : submit}</button>
    </form>
  );
}
