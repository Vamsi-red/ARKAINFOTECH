"use client";
import { useRef, useState } from "react";
import { markdown, readingMinutes } from "@/lib/markdown";
import { createClient } from "@/lib/supabase/client";
import { toWebp } from "@/lib/to-webp";

// Markdown under the hood (safe, portable), but written with a toolbar, shortcuts and
// drag/paste image upload. Side-by-side preview on wide screens, tabs on phones.
type Fmt = { label: string; title: string; wrap?: [string, string]; line?: string; key?: string };
const TOOLS: Fmt[] = [
  { label: "H2", title: "Heading", line: "## " },
  { label: "H3", title: "Small heading", line: "### " },
  { label: "B", title: "Bold (Ctrl+B)", wrap: ["**", "**"], key: "b" },
  { label: "I", title: "Italic (Ctrl+I)", wrap: ["*", "*"], key: "i" },
  { label: "Link", title: "Link (Ctrl+K)", wrap: ["[", "](https://)"], key: "k" },
  { label: "•", title: "Bullet list", line: "- " },
  { label: "1.", title: "Numbered list", line: "1. " },
  { label: "Quote", title: "Quote", line: "> " },
  { label: "</>", title: "Code", wrap: ["`", "`"] },
];

export default function BodyEditor({ defaultValue }: { defaultValue: string }) {
  const [body, setBody] = useState(defaultValue);
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [state, setState] = useState("");
  const ta = useRef<HTMLTextAreaElement>(null);

  function apply(t: Fmt) {
    const el = ta.current!;
    const { selectionStart: a, selectionEnd: b, value } = el;
    if (t.wrap) {
      const sel = value.slice(a, b) || (t.key === "k" ? "link text" : "text");
      el.setRangeText(t.wrap[0] + sel + t.wrap[1], a, b, "end");
      el.setSelectionRange(a + t.wrap[0].length, a + t.wrap[0].length + sel.length);
    } else {
      const start = value.lastIndexOf("\n", a - 1) + 1; // prefix every selected line
      const block = value.slice(start, b).split("\n").map((l, i) => (t.line === "1. " ? `${i + 1}. ` : t.line) + l.replace(/^(#{2,3} |- |\d+\. |> )/, "")).join("\n");
      el.setRangeText(block, start, b, "end");
    }
    setBody(el.value);
    el.focus();
  }

  async function upload(files: File[]) {
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (!imgs.length) return;
    const sb = createClient();
    for (const raw of imgs) {
      setState(`Uploading ${raw.name}…`);
      const f = await toWebp(raw, 1600);
      const path = `posts/${Date.now()}-${f.name.toLowerCase().replace(/[^a-z0-9.]+/g, "-").slice(-60)}`;
      const { error } = await sb.storage.from("public-media").upload(path, f, { contentType: f.type });
      if (error) { setState(`Upload failed: ${error.message}`); return; }
      const el = ta.current!;
      el.setRangeText(`\n\n![${f.name.replace(/\.[^.]+$/, "")}](${sb.storage.from("public-media").getPublicUrl(path).data.publicUrl})\n\n`, el.selectionStart, el.selectionEnd, "end");
      setBody(el.value);
    }
    setState("Image added ✓. Edit the text in [ ] to describe it.");
  }

  const words = body.trim() ? body.trim().split(/\s+/).length : 0;
  const btn = "min-w-8 rounded-md px-2 py-1 text-sm font-semibold text-navy hover:bg-white";
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="label !mb-0">Article</span>
        <div className="flex gap-1 rounded-lg bg-mist p-1 text-sm xl:hidden">
          {(["write", "preview"] as const).map((t) => <button key={t} type="button" onClick={() => setTab(t)} className={`rounded-md px-3 py-1 capitalize ${tab === t ? "bg-white font-semibold text-navy shadow-sm" : "text-slate-500"}`}>{t}</button>)}
        </div>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <div className={tab === "preview" ? "hidden xl:block" : ""}>
          <div className="flex flex-wrap items-center gap-0.5 rounded-t-lg border border-b-0 border-line bg-mist p-1" role="toolbar" aria-label="Formatting">
            {TOOLS.map((t) => <button key={t.label} type="button" title={t.title} aria-label={t.title} onClick={() => apply(t)} className={btn}>{t.label}</button>)}
            <label className={`${btn} cursor-pointer`} title="Insert image">Image<input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { upload([...(e.target.files ?? [])]); e.target.value = ""; }} /></label>
          </div>
          <textarea ref={ta} name="body" value={body} onChange={(e) => setBody(e.target.value)} aria-label="Article body"
            onKeyDown={(e) => { const t = (e.metaKey || e.ctrlKey) && TOOLS.find((x) => x.key === e.key.toLowerCase()); if (t) { e.preventDefault(); apply(t); } }}
            onPaste={(e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); upload(f); } }}
            onDrop={(e) => { const f = [...e.dataTransfer.files]; if (f.length) { e.preventDefault(); upload(f); } }}
            className="input min-h-[480px] !rounded-t-none font-mono text-sm leading-6" />
        </div>
        <div className={`prose-preview min-h-[480px] overflow-auto rounded-lg border border-line p-5 xl:max-h-[620px] ${tab === "write" ? "hidden xl:block" : ""}`}
          dangerouslySetInnerHTML={{ __html: markdown(body) || "<p class='muted'>Preview appears here as you write.</p>" }} />
      </div>
      <p className="muted mt-2 flex flex-wrap justify-between gap-2 text-xs">
        <span>{words} words · {readingMinutes(body)} min read{state ? ` · ${state}` : ""}</span>
        <span>Tip: drag or paste an image into the text to upload it.</span>
      </p>
    </div>
  );
}
