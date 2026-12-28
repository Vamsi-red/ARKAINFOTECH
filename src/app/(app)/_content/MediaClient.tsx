"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { toWebp } from "@/lib/to-webp";

const clean = (n: string) => n.toLowerCase().replace(/[^a-z0-9.]+/g, "-").slice(-80);

// Upload several files at once straight to storage (browser → Supabase; Vercel's 4.5 MB limit doesn't apply).
export function MediaUpload() {
  const router = useRouter();
  const [state, setState] = useState("");
  async function onFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])];
    if (!files.length) return;
    const sb = createClient();
    let ok = 0;
    for (const [i, raw] of files.entries()) {
      setState(`Uploading ${i + 1} of ${files.length}…`);
      const f = await toWebp(raw); // photos become WebP (max 1920px); SVG and PDF unchanged
      if (f.size > 10 * 1024 * 1024) { setState(`${f.name} is over 10 MB. Compress it first.`); continue; }
      const { error } = await sb.storage.from("public-media").upload(`library/${Date.now()}-${clean(f.name)}`, f, { contentType: f.type });
      if (error) setState(`${f.name}: ${error.message}`); else ok++;
    }
    e.target.value = "";
    setState(`${ok} file${ok === 1 ? "" : "s"} uploaded.`);
    router.refresh();
  }
  return (
    <label className="card flex cursor-pointer flex-col items-center gap-2 border-2 border-dashed border-line py-8 text-center hover:border-brand">
      <span className="font-semibold text-navy">Upload images or PDFs</span>
      <span className="muted text-xs">JPG, PNG, WebP, SVG or PDF · photos are saved as WebP automatically · up to 10 MB each · pick several at once</span>
      <input type="file" multiple accept="image/png,image/jpeg,image/webp,image/svg+xml,application/pdf" className="sr-only" onChange={onFiles} />
      {state ? <span role="status" className="text-sm text-slate-600">{state}</span> : null}
    </label>
  );
}

export function CopyLink({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className="text-xs font-semibold text-brand-600 underline" onClick={async () => { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 1500); }}>{done ? "Copied ✓" : "Copy link"}</button>;
}
