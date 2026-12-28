"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { removeClassMessage, sendClassMessage } from "@/app/actions/class-chat";

type Msg = { id: string; body: string; at: string; name: string; badge: string | null; mine: boolean };
type Chat = { on: boolean; mod: boolean; messages: Msg[] };
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

// A class's chat (students, the trainer and admins). While the class is on it checks for new messages every 4 seconds
// when the tab is visible; for a past class it loads once when opened.
// ponytail: polling, not realtime. Fine for a batch; move to Supabase realtime if classes get to hundreds of students.
export default function ClassChat({ id, live }: { id: string; live: boolean }) {
  const [open, setOpen] = useState(live), [chat, setChat] = useState<Chat | null>(null);
  const [text, setText] = useState(""), [error, setError] = useState(""), [pending, start] = useTransition();
  const list = useRef<HTMLDivElement>(null), reload = useRef(() => {});
  useEffect(() => {
    if (!open) return;
    let stop = false, seq = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => { if (document.hidden) timer = setTimeout(tick, 4000); else load(); };
    const load = () => {
      const n = ++seq;
      fetch(`/api/class-chat/${id}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d: Chat | null) => {
        if (stop || n !== seq) return;
        if (d) setChat(d);
        if (d?.on) timer = setTimeout(tick, 4000);
      }).catch(() => { if (!stop && n === seq) timer = setTimeout(tick, 8000); });
    };
    reload.current = () => { clearTimeout(timer); load(); };
    load();
    return () => { stop = true; clearTimeout(timer); };
  }, [open, id]);
  const count = chat?.messages.length ?? 0;
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [count]);

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (body) start(async () => { const r = await sendClassMessage(id, body); if (r.error) setError(r.error); else { setText(""); setError(""); reload.current(); } });
  };
  const remove = (m: string) => { if (confirm("Remove this message?")) start(async () => { const r = await removeClassMessage(id, m); setError(r.error ?? ""); reload.current(); }); };
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="mt-2 rounded-xl bg-white ring-1 ring-line">
      <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-navy">Class chat{(chat ? chat.on : live) ? <span className="ml-2 text-xs font-normal text-red-700">open now</span> : null}</summary>
      <div className="px-3 pb-3">
        <div ref={list} className="max-h-72 space-y-2 overflow-y-auto rounded-lg bg-mist p-3 text-sm" aria-live="polite">
          {!chat ? <p className="muted">Loading…</p> : count ? chat.messages.map((m) => (
            <div key={m.id} className={m.mine ? "text-right" : ""}>
              <p className="text-xs text-slate-500">{m.mine ? "You" : m.name}{m.badge ? <span className="pill ml-1 bg-sky-50 !py-0 text-navy">{m.badge}</span> : null} · {time(m.at)}
                {chat.mod || m.mine ? <button type="button" onClick={() => remove(m.id)} className="ml-2 text-red-600 underline">Remove</button> : null}</p>
              <p className={`mt-0.5 inline-block max-w-[85%] whitespace-pre-wrap break-words rounded-xl px-3 py-1.5 text-left ${m.mine ? "bg-brand text-white" : "bg-white ring-1 ring-line"}`}>{m.body}</p>
            </div>)) : <p className="muted">{chat.on ? "No messages yet. Ask a question or say hello." : "No messages in this class."}</p>}
        </div>
        {chat?.on ? <form onSubmit={send} className="mt-2 flex gap-2">
            <input className="input" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Message the class" aria-label="Message the class" />
            <button className="btn" disabled={pending || !text.trim()}>Send</button></form>
          : chat ? <p className="muted mt-2 text-xs">The chat is open from 15 minutes before a class until 15 minutes after it ends.</p> : null}
        {error ? <p className="mt-1 text-xs text-red-600" role="alert">{error}</p> : null}
      </div>
    </details>
  );
}
