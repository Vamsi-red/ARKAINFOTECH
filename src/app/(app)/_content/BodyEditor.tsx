"use client";
import { useState } from "react";
import { markdown } from "@/lib/markdown";

// Markdown body with a live preview tab and a small formatting cheat-sheet.
export default function BodyEditor({ defaultValue }: { defaultValue: string }) {
  const [body, setBody] = useState(defaultValue);
  const [tab, setTab] = useState<"write" | "preview">("write");
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="label !mb-0">Article</span>
        <div className="flex gap-1 rounded-lg bg-mist p-1 text-sm">
          {(["write", "preview"] as const).map((t) => <button key={t} type="button" onClick={() => setTab(t)} className={`rounded-md px-3 py-1 capitalize ${tab === t ? "bg-white font-semibold text-navy shadow-sm" : "text-slate-500"}`}>{t}</button>)}
        </div>
      </div>
      <textarea name="body" value={body} onChange={(e) => setBody(e.target.value)} className={`input min-h-[420px] font-mono text-sm leading-6 ${tab === "preview" ? "hidden" : ""}`} aria-label="Article body" />
      {tab === "preview" ? <div className="prose-preview min-h-[420px] rounded-lg border border-line p-5" dangerouslySetInnerHTML={{ __html: markdown(body) || "<p>Nothing to preview yet.</p>" }} /> : null}
      <p className="muted mt-2 text-xs">## Heading · ### Small heading · **bold** · *italic* · - list · 1. list · &gt; quote · [link](https://…) · ![image](https://…)</p>
    </div>
  );
}
