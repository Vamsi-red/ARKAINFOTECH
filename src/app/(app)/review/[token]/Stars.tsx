"use client";
import { useState } from "react";
import { Star } from "@/components/site/ui";

export default function Stars({ initial }: { initial?: number | null }) {
  const [v, setV] = useState(initial ?? 0);
  const [hover, setHover] = useState(0);
  return (
    <div className="flex gap-1 text-4xl" role="radiogroup" aria-label="Rating" onMouseLeave={() => setHover(0)}>
      <input type="hidden" name="rating" value={v || ""} />
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={v === n} aria-label={`${n} star${n === 1 ? "" : "s"}`}
          onMouseEnter={() => setHover(n)} onClick={() => setV(n)} className={(hover || v) >= n ? "text-amber-400" : "text-slate-300"}><Star className="size-9" /></button>
      ))}
    </div>
  );
}
