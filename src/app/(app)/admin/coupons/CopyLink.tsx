"use client";
import { useState } from "react";

export default function CopyLink({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="text-sm font-semibold text-brand-600 underline" title={url}
      onClick={() => navigator.clipboard.writeText(url).then(() => { setDone(true); setTimeout(() => setDone(false), 2000); })}>
      {done ? "Copied!" : "Copy share link"}
    </button>
  );
}
