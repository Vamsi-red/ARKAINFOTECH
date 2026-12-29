"use client";
import { useEffect, useRef, useState } from "react";

type Lang = "python" | "javascript" | "sql";
type Line = { err: boolean; text: string };
const LANGS: Record<Lang, [string, string]> = {
  python: ["Python", 'name = input("Your name: ")\nprint(f"Hello, {name}!")\n\nnums = [4, 8, 15, 16, 23, 42]\nprint("Total:", sum(nums), "Average:", sum(nums) / len(nums))\n'],
  javascript: ["JavaScript", 'const nums = [4, 8, 15, 16, 23, 42];\nconst evens = nums.filter((n) => n % 2 === 0);\nconsole.log("Evens:", evens);\nconsole.log({ total: nums.reduce((a, b) => a + b, 0) });\n'],
  sql: ["SQL", "CREATE TABLE IF NOT EXISTS students (id INTEGER PRIMARY KEY, name TEXT, course TEXT, score INTEGER);\nINSERT INTO students (name, course, score) VALUES ('Asha', 'DevOps', 86), ('Ravi', 'Full stack', 74), ('Meena', 'DevOps', 91);\n\nSELECT course, COUNT(*) AS students, AVG(score) AS average\nFROM students\nGROUP BY course;\n"],
};

// Console lab: write and run Python, JavaScript or SQL (SQLite) right in the browser. The code runs in /lab-runner.html, a
// sandboxed frame with no access to the student's session (see next.config.ts); Stop reloads that frame.
export default function ConsoleLab() {
  const [lang, setLang] = useState<Lang>("python"), [code, setCode] = useState<Record<Lang, string>>({ python: LANGS.python[1], javascript: LANGS.javascript[1], sql: LANGS.sql[1] });
  const [stdin, setStdin] = useState("Arka"), [out, setOut] = useState<Line[]>([]), [status, setStatus] = useState(""), [running, setRunning] = useState(false), [ready, setReady] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null), runId = useRef(0);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const m = e.data as { type: string; text?: string; id?: number };
      if (m.type === "ready") return setReady(true);
      if (m.id !== runId.current) return;
      if (m.type === "status") setStatus(m.text ?? "");
      else if (m.type === "start") setStatus("Running...");
      else if (m.type === "done") { setRunning(false); setStatus(""); }
      else setOut((o) => [...o, { err: m.type === "err", text: m.text ?? "" }].slice(-500));
    };
    addEventListener("message", on);
    frame.current?.contentWindow?.postMessage({ ping: 1 }, "*"); // in case it loaded before this listener
    return () => removeEventListener("message", on);
  }, []);
  const run = () => {
    if (!ready || !frame.current?.contentWindow) return;
    runId.current++; setOut([]); setRunning(true); setStatus("Running...");
    frame.current.contentWindow.postMessage({ id: runId.current, lang, code: code[lang], stdin }, "*"); // opaque-origin frame: "*" is the only target that reaches it
  };
  const stop = () => { setReady(false); setRunning(false); setStatus(""); runId.current++; if (frame.current) frame.current.src = "/lab-runner.html"; }; // a fresh frame: kills the run, empties the SQL database
  const tab = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); run(); return; }
    if (e.key !== "Tab" || e.shiftKey) return;
    e.preventDefault();
    const t = e.currentTarget, a = t.selectionStart, b = t.selectionEnd, v = t.value, pad = lang === "python" ? "    " : "  ";
    setCode((c) => ({ ...c, [lang]: v.slice(0, a) + pad + v.slice(b) }));
    requestAnimationFrame(() => { t.selectionStart = t.selectionEnd = a + pad.length; });
  };
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[1.3fr_1fr]">
      <section className="card p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
          <div className="flex gap-1" role="tablist" aria-label="Language">{(Object.keys(LANGS) as Lang[]).map((l) => (
            <button key={l} type="button" role="tab" aria-selected={l === lang} onClick={() => { setLang(l); setOut([]); }} className={`rounded-md px-3 py-1.5 text-sm font-semibold ${l === lang ? "bg-brand text-white" : "text-slate-600 hover:bg-mist"}`}>{LANGS[l][0]}</button>))}
          </div>
          <div className="ml-auto flex gap-2">
            <button type="button" className="btn-ghost !py-1.5 text-sm" onClick={() => setCode((c) => ({ ...c, [lang]: LANGS[lang][1] }))}>Example</button>
            {running ? <button type="button" className="btn-ghost !py-1.5 text-sm" onClick={stop}>Stop</button> : null}
            <button type="button" className="btn !py-1.5" onClick={run} disabled={!ready || running}>{ready ? "Run" : "Starting..."}</button>
          </div>
        </div>
        <textarea className="block min-h-[420px] w-full resize-y border-0 bg-transparent p-4 font-mono text-[13.5px] leading-relaxed text-ink outline-none" spellCheck={false} autoCapitalize="off" autoCorrect="off"
          value={code[lang]} onChange={(e) => setCode((c) => ({ ...c, [lang]: e.target.value }))} onKeyDown={tab} aria-label={`${LANGS[lang][0]} code`} />
        <p className="border-t border-line px-4 py-2 text-xs text-slate-500">Ctrl + Enter to run. Tab indents.{lang === "sql" ? " SQLite: your tables stay until you press Stop or leave the page." : lang === "python" ? " numpy and pandas load on first import." : ""}</p>
      </section>
      <div className="space-y-4 xl:sticky xl:top-6">
        <section className="card p-0">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5"><h2 className="text-sm font-bold text-navy">Output</h2>{out.length ? <button type="button" className="text-xs text-slate-500 underline" onClick={() => setOut([])}>Clear</button> : null}</div>
          <pre className="max-h-[420px] min-h-48 overflow-auto whitespace-pre-wrap break-words bg-slate-900 p-4 font-mono text-[13px] leading-relaxed text-slate-100" aria-live="polite">
            {status && !out.length ? <span className="text-slate-400">{status}{"\n"}</span> : null}
            {out.map((l, i) => <span key={i} className={l.err ? "text-red-300" : undefined}>{l.text}{"\n"}</span>)}
            {!out.length && !status ? <span className="text-slate-500">Press Run to see the output here.</span> : null}
          </pre>
        </section>
        {lang === "python" ? <label className="card block"><span className="label">Program input (one line per input() call)</span><textarea className="input min-h-20 font-mono text-[13px]" value={stdin} onChange={(e) => setStdin(e.target.value)} /></label> : null}
      </div>
      <iframe ref={frame} src="/lab-runner.html" sandbox="allow-scripts" title="Code runner" className="hidden" />
    </div>
  );
}
