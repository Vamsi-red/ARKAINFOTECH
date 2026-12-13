"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { toWebp } from "@/lib/to-webp";

// Uploads straight from the browser to Supabase Storage (admins only, enforced by storage RLS),
// then hands the stored URL/path to the surrounding form via a hidden input.
// Photos are converted to WebP (max 1920px) in the browser first; `link` adds a "paste an image link" box.
export default function Uploader({ bucket, folder, name, accept, label, current, link }: {
  bucket: "public-media" | "course-files"; folder: string; name: string; accept: string; label: string; current?: string | null; link?: boolean;
}) {
  const [value, setValue] = useState(current ?? "");
  const [state, setState] = useState<string>("");
  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setState(picked.type.startsWith("image/") && picked.type !== "image/svg+xml" ? "Converting to WebP…" : "Uploading…");
    const file = bucket === "public-media" ? await toWebp(picked) : picked;
    setState("Uploading…");
    const sb = createClient();
    const path = `${folder}/${Date.now()}-${file.name.toLowerCase().replace(/[^a-z0-9.]+/g, "-").slice(-80)}`;
    const { error } = await sb.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false });
    if (error) { setState(`Upload failed: ${error.message}`); return; }
    setValue(bucket === "public-media" ? sb.storage.from(bucket).getPublicUrl(path).data.publicUrl : path);
    setState(file !== picked ? `Uploaded as WebP (${Math.round(picked.size / 1024)} KB → ${Math.round(file.size / 1024)} KB)` : `Uploaded ${file.name}`);
  }
  return (
    <span className="block">
      <span className="label">{label}</span>
      <input className="input" type="file" accept={accept} onChange={onFile} />
      {link ? <input className="input mt-2" type="url" value={value.startsWith("https://") ? value : ""} onChange={(e) => { setValue(e.target.value); setState(""); }} placeholder="…or paste an image link (https://…)" aria-label={`${label} link`} /> : null}
      <input type="hidden" name={name} value={value} />
      {state ? <span className="mt-1 block text-xs text-slate-500" role="status">{state}</span> : null}
    </span>
  );
}
