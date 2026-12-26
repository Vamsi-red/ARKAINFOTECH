import type { Metadata } from "next";
import { requireEditor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { mediaUsage, usedBy } from "@/lib/media";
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
      <PageTitle title="Media library" sub="Images and files uploaded through admin. Copy a link to use one anywhere. Files still used on the website can't be deleted. (The site's built-in photos live in the website itself, not here.)" />
      <Flash ok={sp.ok} error={sp.error} />
      <MediaUpload />
      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {files.map((f) => {
          const url = bucket.getPublicUrl(f.path).data.publicUrl, users = usedBy(used, f.path), pdf = f.name.endsWith(".pdf");
          return (
            <figure key={f.path} className="card overflow-hidden p-0">
              <a href={url} target="_blank" rel="noopener" className="block aspect-[4/3] bg-mist">
                {pdf ? <span className="flex h-full items-center justify-center text-sm font-bold text-slate-500">PDF</span> : <img src={url} alt="" loading="lazy" className="h-full w-full object-contain" />}
              </a>
              <figcaption className="space-y-1 p-3 text-xs">
                <p className="truncate font-medium text-navy" title={f.name}>{f.name.replace(/^\d+-/, "")}</p>
                <p className="text-slate-500">{f.folder || "-"} · {kb(Number(f.metadata?.size ?? 0))} · {when(f.created_at ?? "")}</p>
                <div className="flex items-center justify-between gap-2"><CopyLink url={url} />
                  {users.length ? <span className="pill bg-emerald-50 text-emerald-700" title={`Used by: ${users.join(", ")}`}>In use</span> : (
                    <form action={deleteMedia}><input type="hidden" name="base" value={base} /><input type="hidden" name="path" value={f.path} />
                      <Confirm message="Delete this file permanently?" className="text-red-600 underline">Delete</Confirm></form>)}
                </div>
                {users.length ? <p className="text-[11px] text-slate-500" title={users.join(", ")}>Used by: {users.slice(0, 2).join(", ")}{users.length > 2 ? ` +${users.length - 2} more` : ""}</p> : <p className="text-[11px] text-amber-700">Not used anywhere: safe to delete</p>}
              </figcaption>
            </figure>);
        })}
      </div>
      {!files.length ? <p className="muted card mt-6 text-center">No files yet. Upload some above.</p> : null}
    </>
  );
}
