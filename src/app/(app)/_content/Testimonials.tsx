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
  const { data: all } = await sb.from("testimonials").select("*").order("sort_order");
  // new student reviews (not yet published) first, so they get approved
  const data = [...(all ?? []).filter((t) => t.source === "request" && !t.published), ...(all ?? []).filter((t) => !(t.source === "request" && !t.published))];
  const pending = (all ?? []).filter((t) => t.source === "request" && !t.published).length;
  return (
    <>
      <PageTitle title="Testimonials" sub="Student reviews shown in the carousel across the website. Reviews from the review link arrive unpublished with a “Verified student” badge: tick “Show on website” to publish." />
      {pending ? <p className="card mb-6 bg-amber-50 text-sm text-amber-900 ring-amber-200">{pending} new student review{pending === 1 ? "" : "s"} waiting for approval (shown first below).</p> : null}
      <Flash ok={sp.ok} error={sp.error} />
      <Reorder table="testimonials" base={base} items={(data ?? []).map((t) => ({ id: t.id, label: t.name, sub: t.role || undefined }))} />
      <div className="grid gap-4 lg:grid-cols-2">
        {[...(data ?? []), null].map((t) => (
          <div key={t?.id ?? "new"} className="card">
            <form action={saveTestimonial} className="grid gap-3 sm:grid-cols-2"><input type="hidden" name="base" value={base} />
              {t ? <input type="hidden" name="id" value={t.id} /> : null}
              <p className="font-semibold text-navy sm:col-span-2">{t ? t.name : "Add a testimonial"}
                {t?.rating ? <span className="ml-2 text-amber-500">{"★".repeat(t.rating)}</span> : null}
                {t?.verified ? <span className="pill ml-2 bg-emerald-50 text-xs text-emerald-700">Verified student{t.batch_label ? ` · ${t.batch_label}` : ""}</span> : null}
                {t?.source === "request" && !t.published ? <span className="pill ml-2 bg-amber-50 text-xs text-amber-800">New, not published</span> : null}
                {t?.source === "request" && !t.consent ? <span className="mt-1 block text-xs font-normal text-red-600">The student did not agree to public display: keep this private.</span> : null}</p>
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
