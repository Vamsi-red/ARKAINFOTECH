import UnsavedGuard from "@/components/app/UnsavedGuard";
import Sortable from "@/components/app/Sortable";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireEditor, requireHr } from "@/lib/auth";
import type { Area } from "./area";
import { createClient } from "@/lib/supabase/server";
import { saveContent } from "@/app/actions/admin";
import { CONTENT_SCHEMA, HR_CONTENT, type Field } from "@/lib/content-schema";
import { Flash, PageTitle } from "@/components/app/ui";
import Uploader from "@/components/app/Uploader";

export const metadata: Metadata = { title: "Website content" };

const Input = ({ f, name, value }: { f: Field; name: string; value: string }) =>
  f.type === "image" ? (
    <span className="block space-y-2">
      {value ? <img src={value} alt="" className="h-16 w-auto rounded-lg bg-white object-contain p-1 ring-1 ring-line" /> : null}
      <Uploader bucket="public-media" folder="site" name={name} accept="image/png,image/jpeg,image/webp,image/svg+xml,image/avif" label={value ? "Replace image" : "Upload image"} current={value} />
      <input className="input" name={`${name}__url`} type="url" placeholder="…or paste an image URL" aria-label={`${f.label} URL`} />
    </span>
  )
  : f.type === "textarea"
    ? <textarea className="input min-h-20" name={name} defaultValue={value} aria-label={f.label} />
    : <input className="input" name={name} type={f.type === "url" ? "url" : "text"} defaultValue={value} aria-label={f.label} />;

// `only` shows just some sections (e.g. the Job postings page); saving then returns to that page.
export async function Content({ searchParams, base, only, page }: { searchParams: Promise<{ ok?: string; error?: string }>; base: Area | "/hr"; only?: string[]; page?: { path: string; title: string; sub: string } }) {
  if (base !== "/hr") await requireEditor(base);
  else if ((await requireHr()) && !only?.every((k) => HR_CONTENT.includes(k))) redirect("/hr"); // HR: job postings only
  const sp = await searchParams;
  const sb = await createClient();
  const { data } = await sb.from("site_content").select("key, value");
  const value = (k: string) => data?.find((r) => r.key === k)?.value;
  const SECTIONS = only ? CONTENT_SCHEMA.filter((d) => only.includes(d.key)).sort((a, b) => only.indexOf(a.key) - only.indexOf(b.key)) : CONTENT_SCHEMA;
  return (
    <>
      <PageTitle title={page?.title ?? "Website content"} sub={page?.sub ?? "Edit text across the public website. Changes go live as soon as you save."} />
      <Flash ok={sp.ok} error={sp.error} />
      <nav className="card mb-6 flex flex-wrap gap-2" aria-label="Sections">{SECTIONS.map((d) => <a key={d.key} href={`#${d.key}`} className="pill bg-mist text-navy hover:bg-brand hover:text-white">{d.label}</a>)}</nav>
      <div className="space-y-6">
        {SECTIONS.map((d) => {
          const v = value(d.key);
          const rows = d.list ? [...((v as Record<string, string>[] | undefined) ?? []), {}, {}] : [];
          return (
            <form key={d.key} id={d.key} action={saveContent} className="card scroll-mt-6"><input type="hidden" name="base" value={base} /><UnsavedGuard />
              <input type="hidden" name="key" value={d.key} />{page ? <input type="hidden" name="page" value={page.path} /> : null}
              <h2 className="font-bold text-navy">{d.label}</h2>{d.help ? <p className="muted mb-3">{d.help}</p> : <div className="mb-3" />}
              {d.list ? (
                <>
                  <input type="hidden" name="count" value={rows.length} />
                  <Sortable name="order" items={rows.map((row: Record<string, string>, i) => ({ key: String(i), node: (
                    <div className="grid gap-2 rounded-xl bg-mist p-3 sm:grid-cols-[1fr_1fr_auto]">
                      {d.fields.map((f) => <label key={f.name} className="block"><span className="label">{f.label}</span><Input f={f} name={`${i}.${f.name}`} value={row[f.name] ?? ""} /></label>)}
                      {i < rows.length - 2 ? <label className="flex items-center gap-1 self-end text-xs text-red-600"><input type="checkbox" name={`${i}.__delete`} /> remove</label> : <span className="self-end text-xs text-slate-400">new</span>}
                    </div>) }))} />
                  <p className="muted mt-2">Fill an empty row to add an item. Drag ⠿ or use ↑ ↓ to change the order. Save, and two fresh empty rows appear.</p>
                </>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">{d.fields.map((f) => (
                  <label key={f.name} className={`block ${f.type === "textarea" ? "sm:col-span-2" : ""}`}><span className="label">{f.label}</span><Input f={f} name={f.name} value={(v as Record<string, string> | undefined)?.[f.name] ?? ""} /></label>
                ))}</div>
              )}
              <button className="btn mt-4">Save {d.label.toLowerCase()}</button>
            </form>
          );
        })}
      </div>
    </>
  );
}
