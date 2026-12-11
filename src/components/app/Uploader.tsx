"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

// Uploads straight from the browser to Supabase Storage (admins only, enforced by storage RLS),
// then hands the stored URL/path to the surrounding form via a hidden input.
export default function Uploader({ bucket, folder, name, accept, label, current }: {
  bucket: "public-media" | "course-files"; folder: string; name: string; accept: string; label: string; current?: string | null;
}) {
  const [value, setValue] = useState(current ?? "");
  const [state, setState] = useState<string>("");
  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setState("Uploading…");
    const sb = createClient();
    const path = `${folder}/${Date.now()}-${file.name.toLowerCase().replace(/[^a-z0-9.]+/g, "-").slice(-80)}`;
    const { error } = await sb.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false });
    if (error) { setState(`Upload failed: ${error.message}`); return; }
    setValue(bucket === "public-media" ? sb.storage.from(bucket).getPublicUrl(path).data.publicUrl : path);
    setState(`Uploaded ${file.name}`);
  }
  return (
    <span className="block">
      <span className="label">{label}</span>
      <input className="input" type="file" accept={accept} onChange={onFile} />
      <input type="hidden" name={name} value={value} />
      {state ? <span className="mt-1 block text-xs text-slate-500" role="status">{state}</span> : null}
    </span>
  );
}
