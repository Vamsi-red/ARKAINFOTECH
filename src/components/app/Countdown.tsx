"use client";
import { useEffect, useState } from "react";

// Time left on a test; at zero it submits the form, so answers given so far count.
export default function Countdown({ endsAt, formId }: { endsAt: number; formId: string }) {
  const [left, setLeft] = useState(() => endsAt - Date.now());
  useEffect(() => {
    const t = setInterval(() => {
      const l = endsAt - Date.now();
      setLeft(l);
      if (l <= 0) { clearInterval(t); (document.getElementById(formId) as HTMLFormElement | null)?.requestSubmit(); }
    }, 1000);
    return () => clearInterval(t);
  }, [endsAt, formId]);
  const s = Math.max(0, Math.floor(left / 1000));
  return (
    <p className={`sticky top-2 z-10 mb-4 w-fit rounded-full px-4 py-2 text-sm font-bold shadow ${s < 60 ? "bg-red-600 text-white" : "bg-brand text-white"}`} role="timer" suppressHydrationWarning>
      {s ? `Time left ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "Time is up: submitting…"}
    </p>
  );
}
