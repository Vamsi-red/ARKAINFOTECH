"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { submitPractice } from "@/app/actions/practice";
import { LANGS, same, type Lang, type Test } from "@/lib/practice";
import { OFFLINE } from "./MentorChat";

type Ran = { out: string; err: string };
type Row = { label: string; ok: boolean; input?: string; want?: string; got?: string; err?: string };
const never = () => () => {};

// The editor for a coding problem. Code runs in /lab-runner.html (the Console lab's sandboxed frame, no access to the session),
// once per test with that test's input. Run checks the samples here; Submit runs every test and the server compares the outputs.
// Unsubmitted code is kept in this browser (localStorage) so a reload doesn't lose it; submitted code is saved on the server.
export default function PracticeSolver({ id, starter, saved, samples, inputs, sampleAt, solved, points }: {
  id: string; starter: Partial<Record<Lang, string>>; saved: { lang: Lang; code: string } | null; samples: Test[]; inputs: string[]; sampleAt: number[]; solved: boolean; points: number;
}) {
  const first = (l: Lang) => (saved?.lang === l ? saved.code : starter[l] ?? "");
  const [lang, setLang] = useState<Lang>(saved?.lang ?? "python"), [code, setCode] = useState<Record<Lang, string>>({ python: first("python"), javascript: first("javascript") });
  const [rows, setRows] = useState<Row[]>([]), [status, setStatus] = useState(""), [note, setNote] = useState<{ text: string; good?: boolean } | null>(null), [busy, setBusy] = useState(false), [ready, setReady] = useState(false), [done, setDone] = useState(solved);
  const frame = useRef<HTMLIFrameElement>(null), runId = useRef(0), stopped = useRef(false), waiting = useRef(new Map<number, { out: string[]; err: string[]; resolve: (r: Ran) => void }>());
  const key = `practice:${id}:${lang}`, draft = useSyncExternalStore(never, () => localStorage.getItem(key), () => null);

  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const m = e.data as { type: string; text?: string; id?: number };
      if (m.type === "ready") return setReady(true);
      const w = waiting.current.get(m.id ?? -1);
      if (!w) return;
      if (m.type === "status") setStatus(m.text ?? "");
      else if (m.type === "out") w.out.push(m.text ?? "");
      else if (m.type === "err") w.err.push(m.text ?? "");
      else if (m.type === "done") { waiting.current.delete(m.id!); w.resolve({ out: w.out.join("\n"), err: w.err.join("\n") }); }
    };
    addEventListener("message", on);
    frame.current?.contentWindow?.postMessage({ ping: 1 }, "*"); // in case it loaded before this listener
    return () => removeEventListener("message", on);
  }, []);
  // one run of the code with this input (the frame runs one thing at a time, so callers wait for each)
  const exec = (stdin: string) => new Promise<Ran>((resolve) => {
    const n = ++runId.current;
    waiting.current.set(n, { out: [], err: [], resolve });
    frame.current?.contentWindow?.postMessage({ id: n, lang, code: code[lang], stdin, fresh: true }, "*"); // opaque-origin frame: "*" is the only target that reaches it
  });
  const stop = () => {
    stopped.current = true; setReady(false);
    waiting.current.forEach((w) => w.resolve({ out: "", err: "Stopped." })); waiting.current.clear();
    if (frame.current) frame.current.src = "/lab-runner.html";
  };
  const begin = () => { stopped.current = false; setBusy(true); setRows([]); setNote(null); };
  const end = () => { setBusy(false); setStatus(""); };

  const runSamples = async () => {
    if (!ready || busy) return;
    begin();
    const tests = samples.length ? samples : [{ in: "", out: "", sample: true }], got: Row[] = [];
    for (const [i, t] of tests.entries()) {
      setStatus(`Running ${samples.length ? `sample ${i + 1} of ${samples.length}` : "your code"}...`);
      const r = await exec(t.in);
      if (stopped.current) return end();
      got.push(samples.length ? { label: `Sample ${i + 1}`, ok: same(r.out, t.out), input: t.in, want: t.out, got: r.out, err: r.err } : { label: "Your output", ok: !r.err, got: r.out, err: r.err });
      setRows([...got]);
    }
    end();
  };
  const submit = async () => {
    if (!ready || busy || !code[lang].trim()) return;
    begin();
    const outs: string[] = [], errs: string[] = [];
    for (const [i, input] of inputs.entries()) {
      setStatus(`Running test ${i + 1} of ${inputs.length}...`);
      const r = await exec(input);
      if (stopped.current) return end();
      outs.push(r.out); errs.push(r.err);
    }
    setStatus("Checking your answers...");
    const res = await submitPractice(id, lang, code[lang], outs).catch(() => ({ error: OFFLINE }));
    end();
    if ("error" in res) return setNote({ text: res.error });
    localStorage.removeItem(key);
    setRows(res.results.map((ok, i) => {
      const s = sampleAt.indexOf(i);
      return s >= 0 ? { label: `Test ${i + 1} (sample)`, ok, input: inputs[i], want: samples[s].out, got: outs[i], err: errs[i] } : { label: `Test ${i + 1} (hidden)`, ok, err: ok ? "" : errs[i] };
    }));
    if (res.solved) setDone(true);
    setNote(res.solved ? { good: true, text: res.first ? `Solved: all ${res.total} tests passed, and ${points} points went on your leaderboard.` : `All ${res.total} tests passed.` }
      : { text: `${res.passed} of ${res.total} tests passed. Your code is saved: fix it and submit again.` });
  };
  const edit = (v: string) => { setCode((c) => ({ ...c, [lang]: v })); localStorage.setItem(key, v); };
  const keys = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); void runSamples(); return; }
    if (e.key !== "Tab" || e.shiftKey) return;
    e.preventDefault();
    const t = e.currentTarget, a = t.selectionStart, b = t.selectionEnd, v = t.value, pad = lang === "python" ? "    " : "  ";
    edit(v.slice(0, a) + pad + v.slice(b));
    requestAnimationFrame(() => { t.selectionStart = t.selectionEnd = a + pad.length; });
  };
  const box = "max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-slate-900 p-2 font-mono text-[12.5px] text-slate-100";

  return (
    <div className="space-y-4">
      <section className="card p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
          <div className="flex gap-1" role="tablist" aria-label="Language">{(Object.keys(LANGS) as Lang[]).map((l) => (
            <button key={l} type="button" role="tab" aria-selected={l === lang} disabled={busy} onClick={() => { setLang(l); setRows([]); setNote(null); }}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold ${l === lang ? "bg-brand text-white" : "text-slate-600 hover:bg-mist"}`}>{LANGS[l]}</button>))}
          </div>
          {done ? <span className="pill bg-emerald-50 text-emerald-700">Solved</span> : null}
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" className="btn-ghost !py-1.5 text-sm" disabled={busy} onClick={() => { if (confirm("Start over? This replaces your code with the starting code.")) edit(starter[lang] ?? ""); }}>Start over</button>
            {busy ? <button type="button" className="btn-ghost !py-1.5 text-sm" onClick={stop}>Stop</button> : null}
            <button type="button" className="btn-ghost !py-1.5 text-sm" onClick={runSamples} disabled={!ready || busy}>{samples.length ? "Run samples" : "Run"}</button>
            <button type="button" className="btn !py-1.5" onClick={submit} disabled={!ready || busy || !code[lang].trim()}>{ready ? "Submit" : "Starting..."}</button>
          </div>
        </div>
        {draft !== null && draft !== code[lang] ? <p className="flex flex-wrap items-center gap-2 border-b border-line bg-amber-50 px-4 py-2 text-sm text-amber-900">You have unsubmitted code from earlier.
          <button type="button" className="font-semibold underline" onClick={() => edit(draft)}>Bring it back</button><button type="button" className="text-amber-800/80 underline" onClick={() => { localStorage.removeItem(key); setCode((c) => ({ ...c })); }}>Discard</button></p> : null}
        <textarea className="block min-h-[380px] w-full resize-y border-0 bg-transparent p-4 font-mono text-[13.5px] leading-relaxed text-ink outline-none" spellCheck={false} autoCapitalize="off" autoCorrect="off"
          value={code[lang]} onChange={(e) => edit(e.target.value)} onKeyDown={keys} aria-label={`${LANGS[lang]} code`} />
        <p className="border-t border-line px-4 py-2 text-xs text-slate-500">Ctrl + Enter runs the samples. Tab indents. Read input with input(){lang === "javascript" ? " (it returns the next line as text)" : ""}.{lang === "python" ? " Python loads the first time you run, about 10 MB." : ""}</p>
      </section>
      {status || note || rows.length ? (
        <section className="card space-y-3" aria-live="polite">
          {status ? <p className="text-sm font-semibold text-navy">{status}</p> : null}
          {note ? <p className={`text-sm font-semibold ${note.good ? "text-emerald-700" : "text-slate-700"}`}>{note.text}</p> : null}
          {rows.map((r, i) => (
            <div key={i} className="rounded-lg p-3 ring-1 ring-line">
              <p className="flex items-center justify-between text-sm"><b className="text-navy">{r.label}</b>
                {r.label === "Your output" ? null : <span className={`pill ${r.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{r.ok ? "Passed" : "Failed"}</span>}</p>
              {r.want !== undefined || r.got !== undefined ? <div className={`mt-2 grid gap-2 ${r.want !== undefined ? "sm:grid-cols-3" : ""}`}>
                {r.input !== undefined ? <div><p className="muted mb-1 text-xs">Input</p><pre className={box}>{r.input || " "}</pre></div> : null}
                {r.want !== undefined ? <div><p className="muted mb-1 text-xs">Expected</p><pre className={box}>{r.want}</pre></div> : null}
                <div><p className="muted mb-1 text-xs">Your output</p><pre className={box}>{r.got || " "}</pre></div>
              </div> : null}
              {r.err ? <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-red-50 p-2 font-mono text-[12.5px] text-red-800">{r.err}</pre> : null}
            </div>))}
        </section>) : null}
      <iframe ref={frame} src="/lab-runner.html" sandbox="allow-scripts" title="Code runner" className="hidden" />
    </div>
  );
}
