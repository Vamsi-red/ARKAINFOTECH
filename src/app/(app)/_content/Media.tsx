import type { Metadata } from "next";
import { requireEditor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { mediaUsage } from "@/lib/media";
import { deleteMedia } from "@/app/actions/admin";
import { Flash, PageTitle, when } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import { CopyLink, MediaUpload } from "./MediaClient";
import type { Area } from "./area";

export const metadata: Metadata = { title: "Media library" };
const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export async function Media({ searchParams, base }: { searchParams: Promise<{ ok?: string; error?: string }>; base: Area }) {
  await requireEditor(base);
  const sp = await searchParams;
  const sb = await createClient();
  const bucket = sb.storage.from("public-media");
  const { data: top } = await bucket.list("", { limit: 100 });
  const folders = (top ?? []).filter((x) => !x.id).map((x) => x.name);
  const lists = await Promise.all(folders.map((f) => bucket.list(f, { limit: 1000, sortBy: { column: "created_at", order: "desc" } })
    .then((r) => (r.data ?? []).filter((x) => x.id).map((x) => ({ ...x, path: `${f}/${x.name}`, folder: f })))));
  const files = [...lists.flat(), ...(top ?? []).filter((x) => x.id).map((x) => ({ ...x, path: x.name, folder: "" }))]
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  const used = await mediaUsage();
  return (
    <>
      <PageTitle title="Media library" sub="Every image and file uploaded for the website. Copy a link to use it in a blog post, course or website section." />
      <Flash ok={sp.ok} error={sp.error} />
      <MediaUpload />
      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {files.map((f) => {
          const url = bucket.getPublicUrl(f.path).data.publicUrl, inUse = used.includes(f.path), pdf = f.name.endsWith(".pdf");
          return (
            <figure key={f.path} className="card overflow-hidden p-0">
              <a href={url} target="_blank" rel="noopener" className="block aspect-[4/3] bg-mist">
                {pdf ? <span className="flex h-full items-center justify-center text-3xl">📄</span> : <img src={url} alt="" loading="lazy" className="h-full w-full object-contain" />}
              </a>
              <figcaption className="space-y-1 p-3 text-xs">
                <p className="truncate font-medium text-navy" title={f.name}>{f.name.replace(/^\d+-/, "")}</p>
                <p className="text-slate-500">{f.folder || "—"} · {kb(Number(f.metadata?.size ?? 0))} · {when(f.created_at ?? "")}</p>
                <div className="flex items-center justify-between gap-2"><CopyLink url={url} />
                  {inUse ? <span className="pill bg-emerald-50 text-emerald-700" title="Used on the website — remove it there first">In use</span> : (
                    <form action={deleteMedia}><input type="hidden" name="base" value={base} /><input type="hidden" name="path" value={f.path} />
                      <Confirm message="Delete this file permanently?" className="text-red-600 underline">Delete</Confirm></form>)}
                </div>
              </figcaption>
            </figure>);
        })}
      </div>
      {!files.length ? <p className="muted card mt-6 text-center">No files yet — upload some above.</p> : null}
    </>
  );
}
