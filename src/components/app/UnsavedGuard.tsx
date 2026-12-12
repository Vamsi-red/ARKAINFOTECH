"use client";
import { useEffect, useRef } from "react";

// Put inside a <form>: once something is typed, leaving the page (link, back, close tab) asks first. Saving clears it.
export default function UnsavedGuard() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    let dirty = false;
    const mark = () => { dirty = true; };
    const clear = () => { dirty = false; };
    const leave = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    const click = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest("a[href]") as HTMLAnchorElement | null;
      if (!dirty || !a || a.target === "_blank" || form.contains(a)) return;
      if (!confirm("You have unsaved changes. Leave without saving?")) e.preventDefault(); else dirty = false;
    };
    form.addEventListener("input", mark); form.addEventListener("change", mark); form.addEventListener("submit", clear);
    window.addEventListener("beforeunload", leave); document.addEventListener("click", click, true);
    return () => { form.removeEventListener("input", mark); form.removeEventListener("change", mark); form.removeEventListener("submit", clear); window.removeEventListener("beforeunload", leave); document.removeEventListener("click", click, true); };
  }, []);
  return <span ref={ref} hidden />;
}
