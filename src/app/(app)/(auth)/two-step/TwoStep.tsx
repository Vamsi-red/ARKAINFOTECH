"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

// With factorId: the code step. Without: setup (a new authenticator, its QR code and key, then the first code).
export default function TwoStep({ factorId, next }: { factorId: string | null; next: string }) {
  const [sb] = useState(createClient);
  const [setup, setSetup] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (factorId || started.current) return;
    started.current = true;
    (async () => {
      // a setup left half-way can't be finished (its QR code isn't shown again): clear it and start a new one
      const { data: list } = await sb.auth.mfa.listFactors();
      for (const f of list?.all ?? []) if (f.status !== "verified") await sb.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", issuer: "Arka Infotech", friendlyName: `Phone ${new Date().toISOString().slice(0, 16)}` });
      if (error || !data) return setError(`Couldn't start the setup: ${error?.message ?? "please reload the page"}.`);
      setSetup({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    })();
  }, [factorId, sb]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const id = factorId ?? setup?.id;
    if (!id) return;
    setBusy(true); setError("");
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: id, code: code.replace(/\D/g, "") });
    if (error) {
      setBusy(false);
      return setError(error.code === "mfa_verification_failed" || /invalid/i.test(error.message) ? "That code didn't match. Type the newest code from the app (they change every 30 seconds), and check your phone's time is set automatically." : error.message);
    }
    window.location.assign(next); // a full load, so the server sees the session's new level
  }

  if (!factorId && !setup) return error ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p> : <p className="muted text-sm">Getting your setup ready…</p>;
  return (
    <form onSubmit={submit} className="space-y-4">
      {setup ? <ol className="list-decimal space-y-3 pl-5 text-sm text-slate-700">
        <li>Install an authenticator app on your phone: Google Authenticator, Microsoft Authenticator or Authy.</li>
        <li>In the app, add an account and scan this code:
          <img src={setup.qr} alt="QR code for your authenticator app" className="mt-2 h-44 w-44 rounded-lg border border-line bg-white p-2" />
          <span className="mt-2 block text-xs text-slate-500">Can&apos;t scan it? Type this key instead:</span>
          <code className="mt-1 block break-all rounded bg-slate-100 px-2 py-1 text-xs" data-secret>{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</code></li>
        <li>Type the 6-digit code the app shows.</li>
      </ol> : null}
      <label className="block"><span className="label">6-digit code</span>
        <input className="input text-center text-lg tracking-[0.4em]" name="code" inputMode="numeric" autoComplete="one-time-code" required autoFocus={!setup}
          pattern="[0-9 ]{6,7}" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} /></label>
      {error ? <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</p> : null}
      <button className="btn w-full" disabled={busy}>{busy ? "Checking…" : setup ? "Turn on two-step sign-in" : "Continue"}</button>
    </form>
  );
}
