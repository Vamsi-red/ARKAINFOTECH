"use client";
import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { interviewReport, interviewTurn, readResumeFile } from "@/app/actions/ai";
import type { Turn } from "@/lib/gemini";
import { INTERVIEWER, QUESTIONS, type Report, type Setup } from "@/lib/interview";
import { OFFLINE } from "./MentorChat";
import Uploader from "./Uploader";

// The AI mock interview, built to feel like the real thing: the details (role, job post, resume), a get-ready step (the rules,
// consent to recording, a microphone and speaker check), then a call with Kiran, who speaks in a natural voice. Spoken answers
// are recorded and written down word for word, fillers kept, for the report. The interview stays in this browser (localStorage);
// recordings go to the AI only to be written down and aren't kept.
type Room = { setup: Setup; turns: Turn[]; typed?: boolean; started: number; ended?: number; report?: Report };
type TurnReply = Awaited<ReturnType<typeof interviewTurn>>;
type Mode = "idle" | "speaking" | "listening" | "thinking";

const KEY = "ai-interview-room", VOICE = "kiran-voice", JOIN = "Hello, I'm ready to start.", MAX_ANSWER = 180; // seconds a spoken answer may run
const on = (ev: string) => (cb: () => void) => { addEventListener(ev, cb); return () => removeEventListener(ev, cb); };
const onRoom = (cb: () => void) => { const off = on(KEY)(cb), off2 = on("storage")(cb); return () => { off(); off2(); }; }, onVoice = on(VOICE), never = () => () => {};
const save = (r: Room | null) => { if (r) localStorage.setItem(KEY, JSON.stringify(r)); else localStorage.removeItem(KEY); dispatchEvent(new Event(KEY)); };
const live = () => { try { return JSON.parse(localStorage.getItem(KEY) || "null") as Room | null; } catch { return null; } }; // the room as saved now (async steps read this, not a stale render)
const mmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const answeredIn = (turns: Turn[]) => turns.filter((t) => t.role === "user").length - 1; // the first turn only joins the call
const askedIn = (turns: Turn[]) => turns.filter((t) => t.role === "model").length;

/* ---------- sound: Kiran's voice out and the student's microphone in, both through Web Audio so the avatar moves with them ---------- */
let ctx: AudioContext | null = null, out: AnalyserNode | null = null, inn: AnalyserNode | null = null, mic: MediaStream | null = null;
let src: AudioBufferSourceNode | null = null, talking = false, voiceId = 0;
let queued: { text: string; audio?: string } | null = null, lastVoice: { text: string; audio: string } | null = null;
const audio = () => { if (!ctx) { ctx = new AudioContext(); out = ctx.createAnalyser(); out.fftSize = 512; out.connect(ctx.destination); } return ctx; };
const setTalking = (v: boolean) => { talking = v; dispatchEvent(new Event(VOICE)); };
function level(a: AnalyserNode | null) {
  if (!a) return 0;
  const d = new Uint8Array(a.fftSize);
  a.getByteTimeDomainData(d);
  let sum = 0;
  for (const v of d) sum += ((v - 128) / 128) ** 2;
  return Math.min(1, Math.sqrt(sum / d.length) * 4);
}
async function openMic() {
  if (mic?.active) return mic;
  mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const c = audio();
  inn = c.createAnalyser(); inn.fftSize = 512;
  c.createMediaStreamSource(mic).connect(inn);
  return mic;
}
const closeMic = () => { mic?.getTracks().forEach((t) => t.stop()); mic = null; inn = null; };
function hush() {
  voiceId++;
  if (src) { try { src.stop(); } catch { /* already stopped */ } src = null; }
  window.speechSynthesis?.cancel();
  setTalking(false);
}
// Kiran speaks: Google's natural voice when the server sent one, else the browser's best English voice. then() runs when Kiran stops.
async function speak(text: string, wav?: string, then?: () => void) {
  hush();
  const id = voiceId, done = () => { if (id === voiceId) { setTalking(false); then?.(); } };
  if (wav) {
    try {
      const c = audio();
      await c.resume();
      const buf = await c.decodeAudioData(Uint8Array.from(atob(wav), (ch) => ch.charCodeAt(0)).buffer);
      if (id !== voiceId) return;
      const s = c.createBufferSource();
      s.buffer = buf; s.connect(out!); s.onended = done; src = s; lastVoice = { text, audio: wav };
      setTalking(true); s.start();
      return;
    } catch { /* the browser couldn't play it: use its own voice */ }
  }
  const sy = window.speechSynthesis;
  if (!sy) return done();
  const en = sy.getVoices().filter((v) => v.lang.startsWith("en")), nice = (v: SpeechSynthesisVoice) => /natural|neural|online|enhanced|premium/i.test(v.name);
  const u = new SpeechSynthesisUtterance(text);
  u.voice = en.find((v) => v.lang === "en-IN" && nice(v)) ?? en.find(nice) ?? en.find((v) => v.lang === "en-IN") ?? en.find((v) => /google/i.test(v.name)) ?? en[0] ?? null;
  u.lang = u.voice?.lang ?? "en-IN"; u.rate = 0.95;
  u.onstart = () => { if (id === voiceId) setTalking(true); };
  u.onend = done; u.onerror = done;
  sy.speak(u);
}
// a soft two-note chime for the speaker check
function chime() {
  const c = audio();
  void c.resume();
  [523, 784].forEach((f, i) => {
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.22;
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(g); g.connect(out!); o.start(t); o.stop(t + 0.5);
  });
}

// Join the call: Kiran's greeting and first question, played by the room once it opens. Returns an error message, or "".
async function begin(setup: Setup, typed: boolean) {
  const turns: Turn[] = [{ role: "user", text: JOIN }];
  const r = await interviewTurn(setup, turns).catch(() => ({ error: OFFLINE }));
  if ("error" in r) return r.error;
  if (!r.text) return "Kiran didn't answer. Please try again.";
  queued = { text: r.text, audio: r.audio };
  save({ setup, typed, started: Date.now(), turns: [...turns, { role: "model", text: r.text }] });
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

// Kiran: a glowing orb that breathes when idle, swells with Kiran's voice, turns green and moves with the student's voice while
// recording, and shows a turning arc while thinking. Driven by requestAnimationFrame (styles set directly, no re-renders).
function Orb({ mode, size = 168 }: { mode: Mode; size?: number }) {
  const core = useRef<HTMLSpanElement>(null), rings = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    let raf = 0, smooth = 0;
    const tick = (t: number) => {
      const l = mode === "speaking" ? level(out) : mode === "listening" ? level(inn) : 0;
      smooth += (l - smooth) * 0.2;
      const breathe = Math.sin(t / 900) * 0.025;
      if (core.current) core.current.style.transform = `scale(${1 + breathe + smooth * 0.12})`;
      rings.current.forEach((r, i) => { if (r) { r.style.transform = `scale(${1 + breathe * (i + 1) + smooth * (0.3 + i * 0.25)})`; r.style.opacity = String(Math.min(1, 0.55 - i * 0.15 + smooth * 0.5)); } });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode]);
  const tint = mode === "listening" ? "bg-emerald-400/10 ring-emerald-300/40" : "bg-sky-400/10 ring-sky-300/40";
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} aria-hidden>
      {[0, 1, 2].map((i) => <span key={i} ref={(el) => { rings.current[i] = el; }} className={`absolute rounded-full ring-1 transition-colors duration-500 ${tint}`} style={{ inset: `${14 - i * 9}%` }} />)}
      {mode === "thinking" ? <span className="absolute inset-[17%] animate-spin rounded-full border-2 border-transparent border-t-sky-200/90" style={{ animationDuration: "1.4s" }} /> : null}
      <span ref={core} className="absolute inset-[22%] rounded-full shadow-[0_0_40px_rgba(56,189,248,0.45)]" style={{ background: mode === "listening" ? "radial-gradient(circle at 35% 30%, #d1fae5, #34d399 30%, #059669 62%, #064e3b)" : "radial-gradient(circle at 35% 30%, #bae6fd, #38bdf8 30%, #2563eb 62%, #1e3a8a)" }} />
    </span>
  );
}

// the student's microphone level, five bars
function MicBars({ live: on }: { live: boolean }) {
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const l = on ? level(inn) : 0;
      bars.current.forEach((b, i) => { if (b) b.style.transform = `scaleY(${Math.max(0.15, Math.min(1, l * (1.6 - Math.abs(i - 2) * 0.35)))})`; });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [on]);
  return <span className="flex h-6 items-end gap-1" aria-hidden>{[0, 1, 2, 3, 4].map((i) => <span key={i} ref={(el) => { bars.current[i] = el; }} className={`h-full w-1.5 origin-bottom rounded-full ${on ? "bg-emerald-400" : "bg-white/30"}`} style={{ transform: "scaleY(0.15)" }} />)}</span>;
}

function Transcript({ turns }: { turns: Turn[] }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold text-navy">Transcript</summary>
      <div className="mt-2 space-y-2">{turns.slice(1).map((t, i) => <p key={i} className="whitespace-pre-wrap"><b className={t.role === "model" ? "text-navy" : "text-brand-600"}>{t.role === "model" ? INTERVIEWER.name : "You"}:</b> {t.text}</p>)}</div>
    </details>
  );
}

// Step 1: the role, the job post and the resume.
function SetupForm({ resume, uid }: { resume: string; uid: string }) {
  const [role, setRole] = useState(""), [job, setJob] = useState(""), [cv, setCv] = useState(resume), [ready, setReady] = useState<Setup | null>(null);
  if (ready) return <Lobby setup={ready} back={() => setReady(null)} />;
  return (
    <form className="card space-y-4" onSubmit={(e) => { e.preventDefault(); setReady({ role: role.trim(), job: job.trim(), resume: cv.trim() }); }}>
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-navy p-1"><Orb mode="idle" size={52} /></span>
        <div>
          <h2 className="font-bold text-navy">Interview with {INTERVIEWER.name}, our AI interviewer</h2>
          <p className="muted text-sm">A spoken one-to-one interview for the role you want. {INTERVIEWER.name} asks {QUESTIONS} questions on your resume and the job, one at a time, and digs deeper when an answer is thin. Your answers are recorded and you get a report at the end. It takes about 15 minutes.</p>
        </div>
      </div>
      <label className="block"><span className="label">Role you&apos;re preparing for</span><input className="input" value={role} onChange={(e) => setRole(e.target.value)} required minLength={3} maxLength={200} placeholder="e.g. Junior DevOps Engineer" /></label>
      <label className="block"><span className="label">Job description</span><textarea className="input" value={job} onChange={(e) => setJob(e.target.value)} required minLength={30} maxLength={8000} rows={5} placeholder="Paste the job post, or write what the role needs: skills, tools, experience." /></label>
      <div className="space-y-2">
        <ResumeUpload uid={uid} onText={setCv} />
        <label className="block"><span className="label">Your resume</span><textarea className="input font-mono text-[13px]" required minLength={100} maxLength={15000} rows={8} value={cv} onChange={(e) => setCv(e.target.value)} placeholder="Upload your resume above, or paste it here." />
          <span className="muted mt-1 block text-xs">Filled in from your Resume builder. Upload another, edit it or paste one.</span></label>
      </div>
      <button className="btn">Continue</button>
    </form>
  );
}

// Step 2: get ready. The rules, the recording notice and consent, and a microphone and speaker check, like the lobby of a real call.
function Lobby({ setup, back }: { setup: Setup; back: () => void }) {
  const [pending, start] = useTransition(), [error, setError] = useState("");
  const [agree, setAgree] = useState(false), [typedPick, setTyped] = useState(false), [micOn, setMicOn] = useState(false), [heard, setHeard] = useState(false);
  const canRecord = useSyncExternalStore(never, () => !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined", () => true);
  const typed = typedPick || !canRecord, meter = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!micOn) return;
    let raf = 0;
    const tick = () => { const l = level(inn); if (meter.current) meter.current.style.width = `${Math.round(l * 100)}%`; if (l > 0.12) setHeard(true); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [micOn]);
  const noMic = "We couldn't use your microphone. Allow it from the icon at the left of the address bar and reload the page, or type your answers instead.";
  const testMic = async () => { setError(""); try { await openMic(); await audio().resume(); setMicOn(true); } catch { setError(noMic); } };
  const join = () => start(async () => {
    setError("");
    void audio().resume();
    if (!typed) { try { await openMic(); } catch { setError(noMic); return; } }
    setError(await begin(setup, typed));
  });
  return (
    <section className="card space-y-5">
      <div className="flex items-start gap-4">
        <span className="rounded-2xl bg-navy p-1.5"><Orb mode="idle" size={64} /></span>
        <div>
          <p className="muted text-xs font-semibold uppercase tracking-wide">Before you join</p>
          <h2 className="text-lg font-bold text-navy">{setup.role} interview with {INTERVIEWER.name}</h2>
          <p className="muted text-sm">{QUESTIONS} questions · about 15 minutes · recorded</p>
        </div>
      </div>
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
        <p className="flex items-center gap-2 font-semibold"><span className="h-2 w-2 rounded-full bg-red-600" aria-hidden />This interview is recorded</p>
        <p className="mt-1">Your spoken answers are written down word for word, including pauses and filler words like “um”, “uh” and “you know”, so your report can show how you really sound. The recordings go to Google’s AI only to be written down, and Arka doesn’t keep them.</p>
      </div>
      <div>
        <h3 className="font-semibold text-navy">How it works</h3>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
          <li>Sit in a quiet room where nobody will disturb you for 15 minutes. Headphones help.</li>
          <li>{INTERVIEWER.name} asks one question at a time. Recording starts as soon as the question ends: answer out loud, then press I’m done.</li>
          <li>You can’t edit or redo a spoken answer, just like a real interview. Take a breath before you start.</li>
          <li>Aim for one to two minutes an answer, three at most. If you don’t know, say so and explain how you would find out.</li>
          <li>Keep notes, other tabs and your phone away. Treat it like the real thing.</li>
          <li>You can end the interview at any time. The report needs at least two answers.</li>
        </ol>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl p-4 ring-1 ring-line">
          <p className="font-semibold text-navy">Microphone</p>
          {typed ? <p className="muted text-sm">Not needed: you’re typing your answers.</p>
            : !micOn ? <><p className="muted text-sm">Check {INTERVIEWER.name} will hear you.</p><button type="button" className="btn-ghost mt-2" onClick={testMic}>Test my microphone</button></>
            : <><p className="muted text-sm">Say a few words: the bar should move.</p>
              <span className="mt-2 block h-2 overflow-hidden rounded-full bg-line"><span ref={meter} className="block h-full w-0 rounded-full bg-emerald-500" /></span>
              <p className={`mt-1 text-xs font-semibold ${heard ? "text-emerald-700" : "text-slate-500"}`}>{heard ? "Microphone working" : "Listening…"}</p></>}
        </div>
        <div className="rounded-xl p-4 ring-1 ring-line">
          <p className="font-semibold text-navy">Speakers</p>
          <p className="muted text-sm">{INTERVIEWER.name} talks out loud. Check you can hear this.</p>
          <button type="button" className="btn-ghost mt-2" onClick={chime}>Play a test sound</button>
        </div>
      </div>
      {canRecord ? <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5" checked={typedPick} onChange={(e) => setTyped(e.target.checked)} /> I can’t speak right now: let me type my answers (filler words won’t be checked).</label>
        : <p className="text-sm text-amber-800">This browser can’t record, so you’ll type your answers. Chrome or Edge on a computer works best.</p>}
      <label className="flex items-start gap-2 text-sm font-medium"><input type="checkbox" className="mt-0.5" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> I understand this interview is recorded and my answers are written down word for word for my feedback.</label>
      {error ? <p className="text-sm text-red-600" role="alert">{error}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn" disabled={pending || !agree || !(typed || heard)} onClick={join}>{pending ? `Connecting you to ${INTERVIEWER.name}…` : "Join interview"}</button>
        <button type="button" className="btn-ghost" onClick={back} disabled={pending}>Back</button>
        {!pending && !typed && !heard ? <span className="muted text-xs">Test your microphone first.</span> : null}
      </div>
    </section>
  );
}

// Step 3: the call.
function InterviewRoom({ room, name }: { room: Room; name: string }) {
  const typed = !!room.typed;
  const [text, setText] = useState(""), [error, setError] = useState(""), [note, setNote] = useState(""), [pending, start] = useTransition();
  const [now, setNow] = useState(0), [recAt, setRecAt] = useState(0), [captions, setCaptions] = useState(true), [again, setAgain] = useState<Blob | null>(null);
  const rec = useRef<MediaRecorder | null>(null), recStart = useRef(0), discard = useRef(false), top = useRef<HTMLDivElement>(null);
  const speaking = useSyncExternalStore(onVoice, () => talking, () => false);
  const asked = askedIn(room.turns), question = room.turns.findLast((t) => t.role === "model")?.text ?? "";
  const waiting = room.turns.at(-1)?.role === "user"; // a typed or last answer is in; Kiran's reply (or the report) hasn't come back
  const recording = recAt > 0;

  const report = (turns: Turn[]) => start(async () => {
    const cur = live();
    if (!cur) return;
    const r = await interviewReport(cur.setup, turns).catch(() => ({ error: OFFLINE }));
    if ("report" in r) save({ ...cur, turns, ended: Date.now(), report: r.report }); else setError(r.error);
  });
  // a reply: the student's words (when spoken) and Kiran's next line, or, after the last answer, the report
  const handle = (base: Turn[], r: TurnReply) => {
    const cur = live();
    if (!cur) return;
    if ("error" in r) { setError(r.error); return; }
    setAgain(null);
    const turns: Turn[] = r.heard !== undefined ? [...base, { role: "user", text: r.heard }] : base;
    if (!r.text) { save({ ...cur, turns }); report(turns); return; }
    save({ ...cur, turns: [...turns, { role: "model", text: r.text }] });
    setNote(r.voice ? `Natural voice unavailable (code ${r.voice}), so your browser’s voice is used.` : "");
    void speak(r.text, r.audio, typed ? undefined : startAnswer);
  };
  const send = (blob: Blob) => {
    const cur = live();
    if (!cur) return;
    setAgain(blob); setError("");
    const fd = new FormData();
    fd.append("audio", blob, "answer");
    start(async () => handle(cur.turns, await interviewTurn(cur.setup, cur.turns, fd).catch(() => ({ error: "Your answer didn’t send. Check your internet, then press Send my answer again." }))));
  };
  const next = (turns: Turn[]) => {
    setError("");
    if (askedIn(turns) >= QUESTIONS) return report(turns);
    start(async () => { const cur = live(); if (cur) handle(turns, await interviewTurn(cur.setup, turns).catch(() => ({ error: OFFLINE }))); });
  };
  async function startAnswer() {
    if (rec.current || typed) return;
    setError("");
    let stream: MediaStream;
    try { stream = await openMic(); } catch { setError("We couldn't use your microphone. Allow it from the icon at the left of the address bar, then press Start answer (reload the page if it still won't start)."); return; }
    hush();
    const type = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
    const r = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 24000 }), parts: Blob[] = [];
    r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    r.onstop = () => {
      const secs = (Date.now() - recStart.current) / 1000;
      rec.current = null; setRecAt(0);
      if (discard.current) return;
      const blob = new Blob(parts, { type: r.mimeType || type || "audio/webm" });
      if (secs < 1.5 || blob.size < 1500) { setError("That was too short to hear. Press Start answer and answer out loud."); return; }
      send(blob);
    };
    discard.current = false; recStart.current = Date.now();
    r.start(); rec.current = r; setRecAt(recStart.current);
  }
  const finish = () => rec.current?.stop();
  const submit = () => {
    const a = text.trim(), cur = live();
    if (!a || pending || !cur) return;
    hush();
    const turns: Turn[] = [...cur.turns, { role: "user", text: a }];
    save({ ...cur, turns }); setText("");
    next(turns);
  };
  const endNow = () => {
    const cur = live();
    if (!cur) return;
    const turns = cur.turns.at(-1)?.role === "user" ? cur.turns : cur.turns.slice(0, -1); // drop the question not answered yet
    const stop = () => { discard.current = true; rec.current?.stop(); hush(); };
    if (answeredIn(turns) < 2) { if (confirm("End the interview? You need to answer two questions or more to get a report.")) { stop(); save(null); } return; }
    if (!confirm("End the interview now and get your report?")) return;
    stop(); setError("");
    report(turns);
  };
  const hear = () => void speak(question, lastVoice?.text === question ? lastVoice.audio : undefined, typed || waiting ? undefined : startAnswer);

  // on joining: play Kiran's first line (a tick later, so React's development double run doesn't cut it off); a clock that also
  // stops an answer at three minutes; on leaving: stop recording, voice and microphone
  const opened = useEffectEvent(() => {
    top.current?.scrollIntoView({ block: "nearest" });
    if (queued) { const q = queued; queued = null; void speak(q.text, q.audio, typed ? undefined : startAnswer); }
  });
  useEffect(() => {
    discard.current = false;
    const first = setTimeout(opened, 0);
    const clock = setInterval(() => { setNow(Date.now()); if (rec.current && Date.now() - recStart.current > MAX_ANSWER * 1000) rec.current.stop(); }, 500);
    return () => { clearTimeout(first); clearInterval(clock); discard.current = true; rec.current?.stop(); hush(); closeMic(); };
  }, []);

  const mode: Mode = pending ? "thinking" : speaking ? "speaking" : recording ? "listening" : "idle";
  const status = pending ? (waiting && asked >= QUESTIONS ? "Writing your report…" : "Thinking…") : speaking ? "Speaking" : recording ? "Listening to you"
    : waiting || again ? "" : typed ? "Your turn: type your answer below" : "Your turn: press Start answer";
  const ghost = "rounded-lg px-3 py-2 text-sm ring-1 ring-white/20 hover:bg-white/10 disabled:opacity-40";
  return (
    <div className="scroll-mt-20 space-y-3" ref={top}>
      <section className="overflow-hidden rounded-2xl bg-[#0b1220] text-white shadow-xl ring-1 ring-white/10">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5 text-sm">
          <p className="flex min-w-0 items-center gap-3"><span className="flex shrink-0 items-center gap-1.5 rounded bg-red-600 px-2 py-0.5 text-[11px] font-bold tracking-wider"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" aria-hidden />REC</span><span className="truncate text-white/85">{room.setup.role} interview</span></p>
          <p className="flex gap-4 tabular-nums text-white/70"><span>Question {Math.min(asked, QUESTIONS)} of {QUESTIONS}</span><span aria-label="Time in the interview">{mmss(now ? now - room.started : 0)}</span></p>
        </header>
        <div className="grid gap-3 p-3 md:grid-cols-[1fr_240px]">
          <div className="flex min-h-72 flex-col items-center justify-center overflow-hidden rounded-xl bg-gradient-to-b from-white/[0.07] to-white/[0.02] p-6 text-center">
            <Orb mode={mode} />
            <p className="mt-3 font-semibold">{INTERVIEWER.name}</p>
            <p className="text-xs text-white/55">{INTERVIEWER.title}</p>
            <p className="mt-2 h-4 text-xs text-sky-200" aria-live="polite">{status}</p>
          </div>
          <div className="hidden flex-col items-center justify-center rounded-xl bg-white/[0.04] p-4 text-center md:flex">
            <span className="grid h-16 w-16 place-items-center rounded-full bg-white/10 text-2xl font-bold" aria-hidden>{name[0]?.toUpperCase()}</span>
            <p className="mt-2 text-sm font-semibold">{name} (you)</p>
            <div className="mt-2"><MicBars live={recording} /></div>
            <p className={`mt-1 text-xs ${recording ? "text-emerald-300" : "text-white/50"}`}>{typed ? "Typing answers" : recording ? `Recording ${mmss(now - recAt)}` : "Mic ready"}</p>
          </div>
        </div>
        {captions && question ? <p className="mx-3 mb-3 rounded-lg bg-black/40 px-4 py-3 text-[15px] leading-relaxed" aria-live="polite"><span className="text-white/50">{INTERVIEWER.name}: </span>{question}</p> : null}
        <footer className="flex flex-wrap items-center gap-2 border-t border-white/10 bg-black/20 px-4 py-3">
          {!typed ? (recording
            ? <button type="button" className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold hover:bg-emerald-500" onClick={finish}>I’m done <span className="font-normal tabular-nums text-white/80">{mmss(now - recAt)} / 3:00</span></button>
            : <button type="button" className="rounded-lg bg-white px-4 py-2 font-semibold text-navy hover:bg-white/90 disabled:opacity-40" onClick={startAnswer} disabled={pending || waiting}>Start answer</button>) : null}
          {again && !pending && !recording ? <button type="button" className={ghost} onClick={() => send(again)}>Send my answer again</button> : null}
          {waiting && !pending ? <button type="button" className={ghost} onClick={() => next(room.turns)}>Try again</button> : null}
          <button type="button" className={ghost} onClick={hear} disabled={recording || pending || !question}>Hear again</button>
          <button type="button" className={ghost} onClick={() => setCaptions(!captions)} aria-pressed={captions}>{captions ? "Hide captions" : "Show captions"}</button>
          <button type="button" className="ml-auto rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold hover:bg-red-500 disabled:opacity-40" onClick={endNow} disabled={pending}>End interview</button>
        </footer>
      </section>
      {typed ? <form className="card space-y-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <label className="block"><span className="label">Your answer</span>
          <textarea className="input min-h-28 resize-y" rows={4} value={text} onChange={(e) => setText(e.target.value)} maxLength={6000} disabled={pending || waiting} placeholder="Type your answer here."
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); } }} /></label>
        <button className="btn" disabled={pending || waiting || !text.trim()}>{asked >= QUESTIONS ? "Submit and finish" : "Submit answer"}</button>
      </form> : null}
      {error ? <p className="text-sm text-red-600" role="alert">{error}</p> : null}
      {note ? <p className="muted text-xs">{note}</p> : null}
      <div className="card"><Transcript turns={room.turns} /></div>
    </div>
  );
}

function ReportCard({ room, report }: { room: Room; report: Report }) {
  const [pending, start] = useTransition(), [error, setError] = useState("");
  const tone = report.rating >= 4 ? "bg-emerald-50 text-emerald-700" : report.rating === 3 ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700";
  const answered = answeredIn(room.turns), fillers = report.fillers ?? [], total = fillers.reduce((n, [, c]) => n + c, 0);
  const again = () => start(async () => {
    setError("");
    void audio().resume();
    if (!room.typed) { try { await openMic(); } catch { setError("We couldn't use your microphone. Allow it from the icon at the left of the address bar and reload the page."); return; } }
    setError(await begin(room.setup, !!room.typed));
  });
  return (
    <section className="card space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-navy p-1"><Orb mode="idle" size={52} /></span>
          <div>
            <p className="muted text-xs font-semibold uppercase tracking-wide">Interview report</p>
            <h2 className="text-lg font-bold text-navy">{room.setup.role}</h2>
            <p className="muted text-sm">With {INTERVIEWER.name} · {answered} of {QUESTIONS} questions answered · took {mmss((room.ended ?? room.started) - room.started)}</p>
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
      <div className="rounded-xl p-4 ring-1 ring-line">
        <h3 className="font-semibold text-navy">How you spoke</h3>
        {room.typed ? <p className="muted mt-1 text-sm">You typed your answers, so filler words weren’t checked. Answer out loud next time to hear how you come across.</p>
          : total ? <><p className="mt-1 text-sm text-slate-700"><b>{total}</b> filler words in {answered} answers, about {Math.round(total / Math.max(1, answered))} an answer. Pause silently instead: a short pause sounds more confident than “um”.</p>
            <ul className="mt-2 flex flex-wrap gap-2">{fillers.map(([w, n]) => <li key={w} className="pill bg-amber-50 text-amber-800">“{w}” × {n}</li>)}</ul></>
          : <p className="mt-1 text-sm text-slate-700">No filler words picked up. Clear and direct: keep it up.</p>}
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
        <button type="button" className="btn" disabled={pending} onClick={again}>{pending ? `Connecting you to ${INTERVIEWER.name}…` : "Practise again"}</button>
        <button type="button" className="btn-ghost" disabled={pending} onClick={() => save(null)}>New interview</button>
      </div>
    </section>
  );
}
