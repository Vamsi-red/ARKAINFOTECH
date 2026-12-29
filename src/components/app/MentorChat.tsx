"use client";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { askAi } from "@/app/actions/ai";
import type { Turn } from "@/lib/gemini";
import { markdown } from "@/lib/markdown";

// AI answers are Markdown: shown with the blog's safe renderer (HTML escaped first). "* " lists and "# " titles become what it supports.
export function AiText({ text }: { text: string }) {
  return <div className="prose-preview ai-md" dangerouslySetInnerHTML={{ __html: markdown(text.replace(/^(\s*)\* /gm, "$1- ").replace(/^# /gm, "## ")) }} />;
}

export const OFFLINE = "Couldn't reach Arka. Reload the page and try again.";
const listen = (cb: () => void) => { addEventListener("storage", cb); addEventListener("ai-chat", cb); return () => { removeEventListener("storage", cb); removeEventListener("ai-chat", cb); }; };

// The AI mentor chat, kept in this browser only. (The AI mock interview is its own room: AiInterview.)
export default function MentorChat({ starters = [] }: { starters?: string[] }) {
  const store = "ai-mentor";
  // the chat lives in localStorage (this browser only), read as an external store so it survives page changes and matches other tabs
  const raw = useSyncExternalStore(listen, () => localStorage.getItem(store), () => null);
  const saved = useMemo(() => { try { return JSON.parse(raw || "null") as { turns: Turn[] } | null; } catch { return null; } }, [raw]);
  const turns = saved?.turns ?? [];
  const [text, setText] = useState(""), [error, setError] = useState(""), [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [turns.length]);
  const setTurns = (t: Turn[]) => {
    if (t.length) localStorage.setItem(store, JSON.stringify({ turns: t.slice(-40) })); else localStorage.removeItem(store);
    dispatchEvent(new Event("ai-chat"));
  };

  const send = (body: string) => {
    const q = body.trim();
    if (!q || pending) return;
    const next: Turn[] = [...turns, { role: "user", text: q }];
    setTurns(next); setText(""); setError("");
    start(async () => {
      // a call that fails outright (network down, or the site was updated while this page was open) shows a message, not the error page
      const r = await askAi(next).catch(() => ({ error: OFFLINE }));
      if ("text" in r) setTurns([...next, { role: "model", text: r.text }]);
      else { setError(r.error); setTurns(turns); setText(q); } // give the question back to try again
    });
  };
  const reset = () => { setTurns([]); setError(""); };

  return (
    <section className="card flex flex-col p-0">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <p className="min-w-0 truncate text-sm font-semibold text-navy">Arka Mentor</p>
        {turns.length ? <button type="button" className="btn-ghost !py-1.5 text-sm" onClick={reset} disabled={pending}>New chat</button> : null}
      </div>
      <div className="max-h-[60vh] min-h-64 space-y-3 overflow-y-auto px-4 py-4 text-[14px] leading-relaxed" aria-live="polite">
        {!turns.length ? (
          <div className="py-6 text-center">
            <p className="font-semibold text-navy">Ask anything about your course, code or career</p>
            <p className="muted mt-1 text-sm">For fees, batches or certificates, use Report issue instead.</p>
            {starters.length ? <div className="mt-4 flex flex-wrap justify-center gap-2">{starters.map((s) => <button key={s} type="button" className="rounded-full px-3 py-1.5 text-sm text-slate-700 ring-1 ring-line hover:bg-mist" onClick={() => send(s)}>{s}</button>)}</div> : null}
          </div>
        ) : turns.map((t, i) => (
          <div key={i} className={t.role === "user" ? "ml-auto w-fit max-w-[85%] rounded-xl rounded-br-sm bg-brand px-3.5 py-2 text-white" : "max-w-[92%] rounded-xl rounded-bl-sm bg-mist px-3.5 py-2.5 text-ink"}>
            {t.role === "user" ? <p className="whitespace-pre-wrap">{t.text}</p> : <AiText text={t.text} />}
          </div>))}
        {pending ? <p className="muted text-sm">Thinking…</p> : null}
        <div ref={end} />
      </div>
      <form className="flex items-end gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <textarea className="input min-h-11 flex-1 resize-y" rows={2} value={text} onChange={(e) => setText(e.target.value)} maxLength={6000} aria-label="Your question"
          placeholder="Ask a question, or paste code and the error…"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }} />
        <button className="btn" disabled={pending || !text.trim()}>Send</button>
      </form>
      {error ? <p className="px-4 pb-3 text-sm text-red-600" role="alert">{error}</p> : null}
    </section>
  );
}
