import Reorder from "./Reorder";
import type { Metadata } from "next";
import { requireEditor } from "@/lib/auth";
import type { Area } from "./area";
import { createClient } from "@/lib/supabase/server";
import { deleteTestimonial, saveTestimonial } from "@/app/actions/admin";
import { Flash, PageTitle } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";

export const metadata: Metadata = { title: "Testimonials" };

export async function Testimonials({ searchParams, base }: { searchParams: Promise<{ ok?: string; error?: string }>; base: Area }) {
  await requireEditor(base);
  const sp = await searchParams;
  const sb = await createClient();
  const { data } = await sb.from("testimonials").select("*").order("sort_order");
  return (
    <>
      <PageTitle title="Testimonials" sub="Student reviews shown in the carousel across the website." />
      <Flash ok={sp.ok} error={sp.error} />
      <Reorder table="testimonials" base={base} items={(data ?? []).map((t) => ({ id: t.id, label: t.name, sub: t.role || undefined }))} />
      <div className="grid gap-4 lg:grid-cols-2">
        {[...(data ?? []), null].map((t) => (
          <div key={t?.id ?? "new"} className="card">
            <form action={saveTestimonial} className="grid gap-3 sm:grid-cols-2"><input type="hidden" name="base" value={base} />
              {t ? <input type="hidden" name="id" value={t.id} /> : null}
              <p className="font-semibold text-navy sm:col-span-2">{t ? t.name : "Add a testimonial"}</p>
              <input className="input" name="name" defaultValue={t?.name} placeholder="Student name" required aria-label="Name" />
              <input className="input" name="role" defaultValue={t?.role} placeholder="e.g. Fresh Graduate" aria-label="Role" />
              <textarea className="input min-h-24 sm:col-span-2" name="quote" defaultValue={t?.quote} placeholder="Quote" required aria-label="Quote" />
              <input type="hidden" name="sort_order" value={t?.sort_order ?? (data?.length ?? 0) + 1} />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="published" defaultChecked={t?.published ?? true} /> Show on website</label>
              <button className="btn sm:w-fit">{t ? "Save" : "Add"}</button>
            </form>
            {t ? <form action={deleteTestimonial} className="mt-3"><input type="hidden" name="base" value={base} /><input type="hidden" name="id" value={t.id} /><Confirm message="Delete this testimonial?" className="text-sm text-red-600 underline">Delete</Confirm></form> : null}
          </div>
        ))}
      </div>
    </>
  );
}
