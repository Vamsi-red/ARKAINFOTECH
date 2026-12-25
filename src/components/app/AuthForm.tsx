"use client";
import { useActionState, useEffect } from "react";
import type { FormState } from "@/app/actions/auth";
import { trackEvent as track } from "@/lib/analytics";
import Turnstile from "@/components/Turnstile";

type Field = { name: string; label: string; type?: string; autoComplete?: string; required?: boolean; minLength?: number; defaultValue?: string };

export default function AuthForm({ action, fields, submit, hidden, event, human }: {
  action: (p: FormState, f: FormData) => Promise<FormState>; fields: Field[]; submit: string; hidden?: Record<string, string>; event?: string; human?: boolean;
}) {
  const [state, run, pending] = useActionState(action, null);
  const formName = event ?? submit.toLowerCase().replace(/\s+/g, "_");
  useEffect(() => {
    if (state?.ok && event === "sign_up") track("sign_up", { method: "email" });
    if (state?.error) track("form_error", { form_name: formName, field: "server" });
  }, [state, event, formName]);
  if (state?.ok) return <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{state.ok}</p>;
  return (
    <form action={(f) => { if (event === "login") sessionStorage.setItem("pending_login", "email"); return run(f); }} className="space-y-4" data-form-name={formName}>
      {Object.entries(hidden ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {fields.map((f) => (
        <label key={f.name} className="block"><span className="label">{f.label}</span>
          <input data-clarity-mask="true" className="input" name={f.name} type={f.type ?? "text"} autoComplete={f.autoComplete} required={f.required ?? true} minLength={f.minLength} defaultValue={f.defaultValue} /></label>
      ))}
      {human ? <Turnstile reset={state} /> : null}
      {state?.error ? <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{state.error}</p> : null}
      <button className="btn w-full" disabled={pending}>{pending ? "Please wait…" : submit}</button>
    </form>
  );
}
