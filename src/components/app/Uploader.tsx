"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { toWebp } from "@/lib/to-webp";

// Uploads straight from the browser to Supabase Storage (who may upload is enforced by storage RLS),
// then hands the stored URL/path to the surrounding form via a hidden input.
// Photos are converted to WebP (max 1920px) in the browser first; `link` adds a "paste an image link" box.
export default function Uploader({ bucket, folder, name, accept, label, current, link, onUploaded }: {
  bucket: "public-media" | "course-files" | "work-files" | "accounts-files" | "student-files" | "staff-files" | "submission-files" | "ticket-files"; folder: string; name: string; accept: string; label: string; current?: string | null; link?: boolean;
  onUploaded?: (value: string) => void; // e.g. save right away instead of waiting for the form's Save button
}) {
  const [value, setValue] = useState(current ?? "");
  const [state, setState] = useState<string>("");
  const [busy, setBusy] = useState(false);
  // warn before leaving (or a form reload) while a file is still uploading
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [busy]);
  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setBusy(true);
    setState(picked.type.startsWith("image/") && picked.type !== "image/svg+xml" ? "Converting to WebP…" : "Uploading…");
    const file = bucket === "public-media" ? await toWebp(picked).catch(() => picked) : picked;
    setState(`Uploading ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)…`);
    const sb = createClient();
    const path = `${folder}/${Date.now()}-${file.name.toLowerCase().replace(/[^a-z0-9.]+/g, "-").slice(-80)}`;
    const { error } = await sb.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false })
      .catch((e: unknown) => ({ error: { message: e instanceof Error ? e.message : "network error" } }));
    setBusy(false);
    if (error) { setState(`Upload failed: ${error.message}`); return; }
    const url = bucket === "public-media" ? sb.storage.from(bucket).getPublicUrl(path).data.publicUrl : path;
    setValue(url);
    setState(file !== picked ? `Uploaded as WebP (${Math.round(picked.size / 1024)} KB → ${Math.round(file.size / 1024)} KB)` : `Uploaded ${file.name}`);
    onUploaded?.(url);
  }
  return (
    <span className="block">
      <span className="label">{label}</span>
      <input className="input" type="file" accept={accept} onChange={onFile} disabled={busy} aria-label={label} />
      {busy ? <span className="upbar mt-2" role="progressbar" aria-label="Uploading" aria-busy="true"><i /></span> : null}
      {link ? <input className="input mt-2" type="url" value={value.startsWith("https://") ? value : ""} onChange={(e) => { setValue(e.target.value); setState(""); }} placeholder="…or paste an image link (https://…)" aria-label={`${label} link`} /> : null}
      <input type="hidden" name={name} value={value} />
      {state ? <span className="mt-1 block text-xs text-slate-500" role="status">{state}</span> : null}
    </span>
  );
}
