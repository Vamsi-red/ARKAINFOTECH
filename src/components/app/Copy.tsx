"use client";
import { useState } from "react";

// Copies text and says "Copied" for two seconds. Where the browser blocks the clipboard (some in-app phone browsers), it shows the text to copy by hand.
export default function Copy({ text, label = "Copy link", className = "text-sm font-semibold text-brand-600 underline" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={className} title={text}
      onClick={() => navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 2000); }, () => window.prompt("Copy this:", text))}>
      {done ? "Copied" : label}
    </button>
  );
}
