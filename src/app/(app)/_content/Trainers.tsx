import Reorder from "./Reorder";
import type { Metadata } from "next";
import { requireEditor } from "@/lib/auth";
import type { Area } from "./area";
import { createClient } from "@/lib/supabase/server";
import { deleteTrainer, saveTrainer } from "@/app/actions/admin";
import { Flash, PageTitle } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import Uploader from "@/components/app/Uploader";

export const metadata: Metadata = { title: "Trainers" };

export async function Trainers({ searchParams, base }: { searchParams: Promise<{ ok?: string; error?: string }>; base: Area }) {
  await requireEditor(base);
  const sp = await searchParams;
  const sb = await createClient();
  const { data } = await sb.from("trainers").select("*").order("sort_order");
  return (
    <>
      <PageTitle title="Trainers" sub={<>Shown on the home, About, Placements and <a className="underline" href="/trainers" target="_blank" rel="noopener">Trainers</a> pages, and on the courses you assign them to (Courses → edit). Add a photo: upload from your computer (saved as WebP) or paste a link.</>} />
      <Flash ok={sp.ok} error={sp.error} />
      <Reorder table="trainers" base={base} items={(data ?? []).map((t) => ({ id: t.id, label: t.name, sub: t.title || undefined }))} />
      <div className="grid gap-4 lg:grid-cols-2">
        {[...(data ?? []), null].map((t) => (
          <div key={t?.id ?? "new"} className="card">
            <form action={saveTrainer} className="grid gap-3 sm:grid-cols-2"><input type="hidden" name="base" value={base} />
              {t ? <input type="hidden" name="id" value={t.id} /> : null}
              <p className="flex items-center gap-3 font-semibold text-navy sm:col-span-2">{t?.photo_url ? <img src={t.photo_url} alt="" className="h-12 w-12 rounded-full object-cover ring-1 ring-line" /> : t ? <span className="grid h-12 w-12 place-items-center rounded-full bg-mist text-xs text-slate-500">No photo</span> : null}{t ? t.name : "Add a trainer"}</p>
              <input className="input" name="name" defaultValue={t?.name} placeholder="Name" required aria-label="Name" />
              <input className="input" name="title" defaultValue={t?.title} placeholder="Title (e.g. Senior DevOps Engineer)" aria-label="Title" />
              <textarea className="input min-h-24 sm:col-span-2" name="bio" defaultValue={t?.bio} placeholder="Short bio" aria-label="Bio" />
              <Uploader bucket="public-media" folder="trainers" name="photo_url" accept="image/png,image/jpeg,image/webp,image/avif" label={t?.photo_url ? "Replace photo (upload or paste a link)" : "Photo: upload from your computer, or paste a link"} current={t?.photo_url} link />
              <label className="block"><span className="label">LinkedIn URL</span><input className="input" name="linkedin_url" type="url" defaultValue={t?.linkedin_url ?? ""} /></label>
              <input type="hidden" name="sort_order" value={t?.sort_order ?? (data?.length ?? 0) + 1} />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="published" defaultChecked={t?.published ?? true} /> Show on website</label>
              <button className="btn sm:w-fit">{t ? "Save" : "Add trainer"}</button>
            </form>
            {t ? <form action={deleteTrainer} className="mt-3"><input type="hidden" name="base" value={base} /><input type="hidden" name="id" value={t.id} /><Confirm message={`Delete ${t.name}?`} className="text-sm text-red-600 underline">Delete</Confirm></form> : null}
          </div>
        ))}
      </div>
    </>
  );
}
