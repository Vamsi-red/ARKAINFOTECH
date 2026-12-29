"use client";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { interviewReport, interviewTurn, readResumeFile } from "@/app/actions/ai";
import Uploader from "./Uploader";
import type { Turn } from "@/lib/gemini";
import { INTERVIEWER, QUESTIONS, type Report, type Setup } from "@/lib/interview";
import { OFFLINE } from "./MentorChat";

// The AI mock interview, built to feel like a call, not a chat: set up (role, job post, resume), then Kiran asks one question
// at a time out loud while the student speaks or types, then a report. Everything stays in this browser (localStorage).
type Room = { setup: Setup; turns: Turn[]; voice: boolean; started: number; ended?: number; report?: Report };
type Rec = { lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null; start(): void; stop(): void };

const KEY = "ai-interview-room", VOICE = "kiran-voice", JOIN = "Hello, I'm ready to start.";
const on = (ev: string) => (cb: () => void) => { addEventListener(ev, cb); return () => removeEventListener(ev, cb); };
const onRoom = (cb: () => void) => { const off = on(KEY)(cb), off2 = on("storage")(cb); return () => { off(); off2(); }; }, onVoice = on(VOICE), never = () => () => {};
const save = (r: Room | null) => { if (r) localStorage.setItem(KEY, JSON.stringify(r)); else localStorage.removeItem(KEY); dispatchEvent(new Event(KEY)); };
const SR = () => { const w = window as unknown as Record<string, (new () => Rec) | undefined>; return w.SpeechRecognition ?? w.webkitSpeechRecognition; };
const mmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const answeredIn = (turns: Turn[]) => turns.filter((t) => t.role === "user").length - 1; // the first turn only joins the call

// Kiran's lines, read aloud by the browser (an Indian English voice where the device has one)
function speak(text: string) {
  const s = window.speechSynthesis;
  if (!s) return;
  s.cancel();
  const u = new SpeechSynthesisUtterance(text), voices = s.getVoices();
  u.voice = voices.find((v) => v.lang === "en-IN") ?? voices.find((v) => v.lang.startsWith("en")) ?? null;
  u.lang = u.voice?.lang ?? "en-IN";
  u.onstart = u.onend = u.onerror = () => dispatchEvent(new Event(VOICE));
  s.speak(u);
}
const hush = () => { window.speechSynthesis?.cancel(); dispatchEvent(new Event(VOICE)); };

// Join the call: Kiran greets the student and asks the first question. Returns an error message, or "".
async function begin(setup: Setup, voice: boolean) {
  const turns: Turn[] = [{ role: "user", text: JOIN }];
  const r = await interviewTurn(setup, turns).catch(() => ({ error: OFFLINE }));
  if (!("text" in r)) return r.error;
  save({ setup, voice, started: Date.now(), turns: [...turns, { role: "model", text: r.text }] });
  if (voice) speak(r.text);
  return "";
}

// Upload a resume (PDF or photo) from the computer: it goes to the student's own folder, the AI reads it into text, the file is deleted.
export function ResumeUpload({ uid, onText }: { uid: string; onText: (text: string) => void }) {
  const [note, setNote] = useState(""), [pending, start] = useTransition();
  return (
    <div>
      <Uploader bucket="student-files" folder={`students/${uid}/resume-read`} name="" accept="application/pdf,image/png,image/jpeg,image/webp" label="Upload your resume from your computer (PDF or a photo)"
        onUploaded={(path) => start(async () => { setNote(""); const r = await readResumeFile(path).catch(() => ({ error: OFFLINE })); if ("text" in r) { onText(r.text); setNote("Read in below. Check it and fix anything it got wrong."); } else setNote(r.error); })} />
      {pending || note ? <p className="mt-1 text-xs font-semibold text-navy" role="status">{pending ? "Reading your resume…" : note}</p> : null}
    </div>
  );
}

export default function AiInterview({ resume, name, uid }: { resume: string; name: string; uid: string }) {
  const raw = useSyncExternalStore(onRoom, () => localStorage.getItem(KEY), () => null);
  const room = useMemo(() => { try { return JSON.parse(raw || "null") as Room | null; } catch { return null; } }, [raw]);
  if (!room?.turns?.length) return <SetupForm resume={resume} uid={uid} />;
  if (room.report) return <ReportCard room={room} report={room.report} />;
  return <InterviewRoom room={room} name={name} />;
}

function Avatar({ talking = false, size = "h-24 w-24 text-4xl" }: { talking?: boolean; size?: string }) {
  return (
    <span className={`relative grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-sky-400 to-brand font-bold text-white ${size}`} aria-hidden>
      {talking ? <span className="absolute inset-0 animate-ping rounded-full ring-4 ring-sky-300/70" /> : null}
      {INTERVIEWER.name[0]}
    </span>
  );
}

function Transcript({ turns }: { turns: Turn[] }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold text-navy">Transcript</summary>
      <div className="mt-2 space-y-2">{turns.slice(1).map((t, i) => <p key={i} className="whitespace-pre-wrap"><b className={t.role === "model" ? "text-navy" : "text-brand-600"}>{t.role === "model" ? INTERVIEWER.name : "You"}:</b> {t.text}</p>)}</div>
    </details>
  );
}

function SetupForm({ resume, uid }: { resume: string; uid: string }) {
  const [pending, start] = useTransition(), [error, setError] = useState(""), [cv, setCv] = useState(resume);
  return (
    <form className="card space-y-4" onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget), v = (k: string) => String(f.get(k) ?? "").trim();
      setError("");
      start(async () => setError(await begin({ role: v("role"), job: v("job"), resume: v("resume") }, f.get("voice") === "on")));
    }}>
      <div className="flex items-start gap-3">
        <Avatar size="h-12 w-12 text-xl" />
        <div>
          <h2 className="font-bold text-navy">Interview with {INTERVIEWER.name}, our AI interviewer</h2>
          <p className="muted text-sm">A spoken one-to-one interview for the role you want: {INTERVIEWER.name} asks {QUESTIONS} questions on your resume and the job, one at a time, and digs deeper when an answer is thin. You get a report at the end. It takes about 15 minutes, so find a quiet place. Speak or type your answers.</p>
        </div>
      </div>
      <label className="block"><span className="label">Role you&apos;re preparing for</span><input className="input" name="role" required minLength={3} maxLength={200} placeholder="e.g. Junior DevOps Engineer" /></label>
      <label className="block"><span className="label">Job description</span><textarea className="input" name="job" required minLength={30} maxLength={8000} rows={5} placeholder="Paste the job post, or write what the role needs: skills, tools, experience." /></label>
      <div className="space-y-2">
        <ResumeUpload uid={uid} onText={setCv} />
        <label className="block"><span className="label">Your resume</span><textarea className="input font-mono text-[13px]" name="resume" required minLength={100} maxLength={15000} rows={8} value={cv} onChange={(e) => setCv(e.target.value)} placeholder="Upload your resume above, or paste it here." />
          <span className="muted mt-1 block text-xs">Filled in from your Resume builder. Upload another, edit it or paste one.</span></label>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="voice" defaultChecked /> {INTERVIEWER.name} speaks the questions out loud</label>
      {error ? <p className="text-sm text-red-600" role="alert">{error}</p> : null}
      <button className="btn" disabled={pending}>{pending ? `Connecting you to ${INTERVIEWER.name}…` : "Start interview"}</button>
    </form>
  );
}

function InterviewRoom({ room, name }: { room: Room; name: string }) {
  const [text, setText] = useState(""), [error, setError] = useState(""), [pending, start] = useTransition();
  const [now, setNow] = useState(0), [listening, setListening] = useState(false), rec = useRef<Rec | null>(null), top = useRef<HTMLDivElement>(null);
  const speaking = useSyncExternalStore(onVoice, () => !!window.speechSynthesis?.speaking, () => false);
  const canListen = useSyncExternalStore(never, () => !!SR(), () => false);
  useEffect(() => { top.current?.scrollIntoView({ block: "nearest" }); const t = setInterval(() => setNow(Date.now()), 1000); return () => { clearInterval(t); rec.current?.stop(); hush(); }; }, []);

  const asked = room.turns.filter((t) => t.role === "model").length;
  const question = room.turns.findLast((t) => t.role === "model")?.text ?? "";
  const waiting = room.turns.at(-1)?.role === "user"; // the answer is in; Kiran's reply (or the report) hasn't come back yet
  const stopMic = () => { rec.current?.stop(); rec.current = null; setListening(false); };

  const report = (turns: Turn[]) => start(async () => {
    const r = await interviewReport(room.setup, turns).catch(() => ({ error: OFFLINE }));
    if ("report" in r) save({ ...room, turns, ended: Date.now(), report: r.report }); else setError(r.error);
  });
  const next = (turns: Turn[]) => {
    setError("");
    if (turns.filter((t) => t.role === "model").length >= QUESTIONS) return report(turns);
    start(async () => {
      const r = await interviewTurn(room.setup, turns).catch(() => ({ error: OFFLINE }));
      if (!("text" in r)) return setError(r.error);
      save({ ...room, turns: [...turns, { role: "model", text: r.text }] });
      if (room.voice) speak(r.text);
    });
  };
  const submit = () => {
    const a = text.trim();
    if (!a || pending || waiting) return;
    stopMic(); hush();
    const turns: Turn[] = [...room.turns, { role: "user", text: a }];
    save({ ...room, turns }); setText("");
    next(turns);
  };
  const endNow = () => {
    const turns = waiting ? room.turns : room.turns.slice(0, -1); // drop the question not answered yet
    if (answeredIn(turns) < 2) { if (confirm("End the interview? You need to answer two questions or more to get a report.")) { stopMic(); hush(); save(null); } return; }
    if (!confirm("End the interview now and get your report?")) return;
    stopMic(); hush(); setError("");
    report(turns);
  };
  const mic = () => {
    if (listening) return stopMic();
    const R = SR();
    if (!R) return;
    hush();
    const r = new R(), base = text.trim() ? `${text.trim()} ` : "";
    r.lang = "en-IN"; r.continuous = true; r.interimResults = true;
    r.onresult = (e) => setText(base + Array.from(e.results, (x) => x[0].transcript.trim()).join(" "));
    r.onend = () => { if (rec.current === r) { rec.current = null; setListening(false); } };
    r.onerror = (e) => { if (/not-allowed/.test(e.error)) setError("Allow the microphone for this site to speak your answers, or type them."); };
    try { r.start(); rec.current = r; setListening(true); setError(""); } catch { setError("The microphone didn't start. Type your answer instead."); }
  };

  const status = pending ? (waiting && asked >= QUESTIONS ? "Writing your report…" : "Thinking…") : speaking ? "Speaking…" : waiting ? "" : "Your turn";
  return (
    <div className="scroll-mt-4 space-y-3" ref={top}>
      <section className="overflow-hidden rounded-2xl bg-navy text-white shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5 text-sm">
          <p className="flex min-w-0 items-center gap-2"><span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-red-500" aria-hidden /><span className="truncate">Interview: {room.setup.role}</span></p>
          <p className="flex gap-3 tabular-nums text-white/80"><span>Question {Math.min(asked, QUESTIONS)} of {QUESTIONS}</span><span aria-label="Time in the interview">{mmss(now ? now - room.started : 0)}</span></p>
        </div>
        <div className="grid gap-3 p-3 md:grid-cols-[1fr_220px]">
          <div className="flex min-h-48 flex-col items-center justify-center rounded-xl bg-white/5 p-6 text-center md:min-h-60">
            <Avatar talking={speaking} />
            <p className="mt-3 font-semibold">{INTERVIEWER.name}</p>
            <p className="text-xs text-white/60">{INTERVIEWER.title}</p>
            <p className="mt-2 h-4 text-xs text-sky-200" aria-live="polite">{status}</p>
          </div>
          <div className="hidden min-h-32 flex-col items-center justify-center rounded-xl bg-white/5 p-4 text-center md:flex">
            <span className="grid h-16 w-16 place-items-center rounded-full bg-white/15 text-2xl font-bold" aria-hidden>{name[0]?.toUpperCase()}</span>
            <p className="mt-2 text-sm font-semibold">{name} (you)</p>
            <p className={`text-xs ${listening ? "text-emerald-300" : "text-white/60"}`}>{listening ? "Mic on, listening" : "Mic off"}</p>
          </div>
        </div>
        <div className="flex items-start gap-3 px-4 pb-4">
          <p className="flex-1 rounded-xl bg-black/30 px-4 py-3 text-[15px] leading-relaxed" aria-live="polite"><span className="text-white/60">{INTERVIEWER.name}: </span>{question}</p>
          <div className="flex shrink-0 flex-col gap-1.5">
            <button type="button" className="rounded-lg px-2.5 py-1.5 text-xs ring-1 ring-white/25 hover:bg-white/10" onClick={() => speak(question)}>Hear again</button>
            <button type="button" className="rounded-lg px-2.5 py-1.5 text-xs ring-1 ring-white/25 hover:bg-white/10" onClick={() => { if (room.voice) hush(); save({ ...room, voice: !room.voice }); }}>{room.voice ? "Voice on" : "Voice off"}</button>
          </div>
        </div>
      </section>

      <form className="card space-y-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <label className="block"><span className="label">Your answer</span>
          <textarea className="input min-h-28 resize-y" rows={4} value={text} onChange={(e) => setText(e.target.value)} maxLength={6000} disabled={pending || waiting}
            placeholder={canListen ? "Press Speak and answer out loud, or type here." : "Type your answer here."}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); } }} /></label>
        <div className="flex flex-wrap items-center gap-2">
          {canListen ? <button type="button" className={listening ? "btn !bg-red-600" : "btn-ghost"} onClick={mic} disabled={pending || waiting}>
            <svg viewBox="0 0 24 24" className="mr-1.5 inline h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
            {listening ? "Stop" : "Speak"}</button> : null}
          <button className="btn" disabled={pending || waiting || !text.trim()}>{asked >= QUESTIONS ? "Submit and finish" : "Submit answer"}</button>
          {waiting && !pending ? <button type="button" className="btn-ghost" onClick={() => next(room.turns)}>Try again</button> : null}
          <button type="button" className="ml-auto text-sm text-red-600 underline" onClick={endNow} disabled={pending}>End interview</button>
        </div>
        {error ? <p className="text-sm text-red-600" role="alert">{error}</p> : null}
        <Transcript turns={room.turns} />
      </form>
    </div>
  );
}

function ReportCard({ room, report }: { room: Room; report: Report }) {
  const [pending, start] = useTransition(), [error, setError] = useState("");
  const tone = report.rating >= 4 ? "bg-emerald-50 text-emerald-700" : report.rating === 3 ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700";
  return (
    <section className="card space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <Avatar size="h-12 w-12 text-xl" />
          <div>
            <p className="muted text-xs font-semibold uppercase tracking-wide">Interview report</p>
            <h2 className="text-lg font-bold text-navy">{room.setup.role}</h2>
            <p className="muted text-sm">With {INTERVIEWER.name} · {answeredIn(room.turns)} of {QUESTIONS} questions answered · took {mmss((room.ended ?? room.started) - room.started)}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-3xl font-bold text-navy">{report.rating}<span className="text-base font-semibold text-slate-500">/5</span></p>
          <span className={`pill ${tone}`}>{report.verdict}</span>
        </div>
      </div>
      <p className="leading-relaxed text-slate-700">{report.summary}</p>
      <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{report.areas.map(([label, n]) => (
        <div key={label}><p className="flex justify-between text-sm"><span>{label}</span><b className="text-navy">{n}/5</b></p>
          <div className="mt-1 flex gap-1" aria-hidden>{[1, 2, 3, 4, 5].map((i) => <span key={i} className={`h-2 flex-1 rounded-full ${i <= n ? "bg-brand" : "bg-line"}`} />)}</div></div>))}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl bg-emerald-50 p-4"><h3 className="font-semibold text-emerald-900">What went well</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{report.strengths.map((s) => <li key={s}>{s}</li>)}</ul></div>
        <div className="rounded-xl bg-amber-50 p-4"><h3 className="font-semibold text-amber-900">What to improve</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{report.improve.map((s) => <li key={s}>{s}</li>)}</ul></div>
      </div>
      {report.answers.length ? <div><h3 className="font-semibold text-navy">Question by question</h3>
        <ol className="mt-1 divide-y divide-line text-sm">{report.answers.map((a, i) => (
          <li key={i} className="flex gap-3 py-2.5"><span className="w-9 shrink-0 font-semibold text-navy">{a.rating}/5</span><div><p className="font-medium">{a.question}</p><p className="muted">{a.note}</p></div></li>))}</ol></div> : null}
      <Transcript turns={room.turns} />
      {error ? <p className="text-sm text-red-600" role="alert">{error}</p> : null}
      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        <button type="button" className="btn" disabled={pending} onClick={() => { setError(""); start(async () => setError(await begin(room.setup, room.voice))); }}>{pending ? `Connecting you to ${INTERVIEWER.name}…` : "Practise again"}</button>
        <button type="button" className="btn-ghost" disabled={pending} onClick={() => save(null)}>New interview</button>
      </div>
    </section>
  );
}
