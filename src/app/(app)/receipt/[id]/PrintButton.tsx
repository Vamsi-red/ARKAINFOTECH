"use client";
export default function PrintButton({ label = "Print / Save as PDF" }: { label?: string }) {
  return <button type="button" className="btn" onClick={() => window.print()}>{label}</button>;
}
export function BackButton() {
  return <button type="button" className="text-sm underline" onClick={() => history.back()}>← Back</button>;
}
