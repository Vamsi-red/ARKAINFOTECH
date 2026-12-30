"use client";
import { useEffect, useRef, useState } from "react";
import { discardVideoUpload, startVideoUpload } from "@/app/actions/videos";

// Upload a video file straight from the browser to Bunny Stream, in 8 MB pieces (the tus protocol): a dropped connection only
// re-sends the current piece, and it waits and carries on by itself. When it's done, the hidden input holds the video id for the form.
// ponytail: resumes within this page only; closing the tab mid-upload means starting again.
const ENDPOINT = "https://video.bunnycdn.com/tusupload", CHUNK = 8 * 1024 * 1024, TRIES = 10;
// every quality from 240p, so the player has something small enough for a weak signal
const RESOLUTIONS = "240p,360p,480p,720p,1080p";
type Ticket = { libraryId: string; videoId: string; expires: number; signature: string };
const mb = (n: number) => `${Math.max(0.1, n / 1048576).toFixed(n < 10485760 ? 1 : 0)} MB`;
const wait = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

function patch(url: string, piece: Blob, offset: number, headers: Record<string, string>, sent: (n: number) => void) {
  return new Promise<number>((ok, fail) => {
    const x = new XMLHttpRequest();
    x.open("PATCH", url);
    for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    x.setRequestHeader("Upload-Offset", String(offset));
    x.setRequestHeader("Content-Type", "application/offset+octet-stream");
    x.upload.onprogress = (e) => sent(e.loaded);
    x.onload = () => { const o = x.getResponseHeader("Upload-Offset"); if (x.status === 204) ok(o ? Number(o) : offset + piece.size); else fail(new Error(String(x.status))); };
    x.onerror = x.ontimeout = () => fail(new Error("network"));
    x.send(piece);
  });
}

async function upload(file: File, t: Ticket, progress: (done: number) => void, retrying: (s: number) => void) {
  const headers = { "Tus-Resumable": "1.0.0", AuthorizationSignature: t.signature, AuthorizationExpire: String(t.expires), VideoId: t.videoId, LibraryId: t.libraryId, EnabledResolutions: RESOLUTIONS };
  let loc = "";
  for (let n = 1; !loc; n++) {
    const r = await fetch(ENDPOINT, { method: "POST", headers: { ...headers, "Upload-Length": String(file.size), "Upload-Metadata": `filetype ${b64(file.type || "video/mp4")},title ${b64(file.name)}` } }).catch(() => null);
    if (r && r.status !== 201) throw new Error(`Bunny refused the upload (${r.status}).`);
    loc = r?.headers.get("Location") ? new URL(r.headers.get("Location")!, ENDPOINT).href : "";
    if (!loc) { if (r || n >= TRIES) throw new Error("Couldn't reach the video server."); retrying(Math.min(30, 2 ** n)); await wait(Math.min(30, 2 ** n)); }
  }
  for (let offset = 0, fails = 0; offset < file.size;) {
    try {
      offset = await patch(loc, file.slice(offset, offset + CHUNK), offset, headers, (n) => progress(offset + n));
      fails = 0;
      progress(offset);
    } catch (e) {
      if (e instanceof Error && /^4\d\d$/.test(e.message) && e.message !== "409") throw new Error(`Bunny refused the upload (${e.message}).`);
      if (++fails > TRIES) throw new Error("The connection kept dropping.");
      const s = Math.min(30, 2 ** fails);
      retrying(s);
      await wait(s);
      const h = await fetch(loc, { method: "HEAD", headers }).catch(() => null); // where the server got to
      const o = Number(h?.headers.get("Upload-Offset"));
      if (h?.ok && h.headers.get("Upload-Offset") !== null && Number.isFinite(o)) offset = o;
    }
  }
}

export default function VideoUpload({ batch, label = "Or upload a video file" }: { batch?: string; label?: string }) {
  const [id, setId] = useState(""), [state, setState] = useState(""), [busy, setBusy] = useState(false), [pct, setPct] = useState(0);
  const box = useRef<HTMLSpanElement>(null), picker = useRef<HTMLInputElement>(null);
  useEffect(() => { // warn before leaving while it uploads, or with an upload not saved yet
    if (!busy && !id) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [busy, id]);
  useEffect(() => { // the form resets once it's saved: the video now belongs to the lesson, so start fresh
    const form = box.current?.closest("form");
    const clear = () => { setId(""); setPct(0); setState(""); };
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);
  const discard = (old: string) => { if (old) discardVideoUpload({ batch }, old).catch(() => {}); };
  function remove() {
    discard(id);
    setId(""); setPct(0); setState("Upload removed.");
    if (picker.current) picker.current.value = "";
  }
  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("video/")) { setState("Pick a video file (MP4, MOV, WebM…)."); return; }
    discard(id); // a different file replaces the upload before it
    setBusy(true); setId(""); setPct(0); setState("Starting…");
    try {
      const t = await startVideoUpload({ batch }, file.name);
      if ("error" in t) throw new Error(t.error);
      await upload(file, t, (done) => { setPct(Math.floor((done / file.size) * 100)); setState(`Uploading ${mb(done)} of ${mb(file.size)}…`); },
        (s) => setState(`Connection lost. Trying again in ${s} s…`));
      setId(t.videoId); setPct(100);
      setState(`Uploaded ${file.name}. Save it now; it plays in a few minutes, once the qualities are ready.`);
    } catch (err) {
      setState(`Upload failed: ${err instanceof Error ? err.message : "please try again"}`);
    }
    setBusy(false);
  }
  return (
    <span className="block" ref={box}>
      <span className="label">{label}</span>
      <input ref={picker} className="input" type="file" accept="video/*" onChange={onFile} disabled={busy} aria-label={label} />
      {busy ? <span className="mt-2 block h-2 overflow-hidden rounded-full bg-mist" role="progressbar" aria-label="Uploading" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <span className="block h-full rounded-full bg-brand-600 transition-all" style={{ width: `${pct}%` }} /></span> : null}
      <input type="hidden" name="bunny_id" value={id} />
      <span className="mt-1 block text-xs text-slate-500" role="status">{state || "Any size. It's converted to 240p–1080p so it plays smoothly on a weak signal."}</span>
      {id && !busy ? <button type="button" onClick={remove} className="mt-1 text-xs text-red-600 underline">Remove this upload</button> : null}
    </span>
  );
}
