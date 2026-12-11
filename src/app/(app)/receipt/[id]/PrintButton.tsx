"use client";
export default function PrintButton() {
  return <button type="button" className="btn" onClick={() => window.print()}>Print / Save as PDF</button>;
}
export function BackButton() {
  return <button type="button" className="text-sm underline" onClick={() => history.back()}>← Back</button>;
}
