"use client";
import type { ReactNode } from "react";

// Submit button that asks before a destructive action.
export default function Confirm({ message, className, children }: { message: string; className?: string; children: ReactNode }) {
  return <button className={className} onClick={(e) => { if (!confirm(message)) e.preventDefault(); }}>{children}</button>;
}
