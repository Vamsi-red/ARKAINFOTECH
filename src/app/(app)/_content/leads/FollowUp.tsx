"use client";
import { useState } from "react";

const plus = (d: number) => new Date(Date.now() + 5.5 * 3600e3 + d * 864e5).toISOString().slice(0, 10);

// Follow-up date with one-tap presets.
export default function FollowUp({ value }: { value: string }) {
  const [v, setV] = useState(value);
  return (
    <div>
      <input className="input" type="date" name="next_follow_up" value={v} onChange={(e) => setV(e.target.value)} aria-label="Next follow-up" />
      <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
        {([["Today", 0], ["Tomorrow", 1], ["In 3 days", 3], ["Next week", 7]] as const).map(([t, d]) => (
          <button key={t} type="button" onClick={() => setV(plus(d))} className="rounded-full bg-mist px-2.5 py-1 font-semibold text-navy hover:bg-brand hover:text-white">{t}</button>
        ))}
        {v ? <button type="button" onClick={() => setV("")} className="rounded-full px-2.5 py-1 text-slate-500 underline">Clear</button> : null}
      </div>
    </div>
  );
}
