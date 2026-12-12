import type { Metadata } from "next";
import { requireEditor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { saveBrochure } from "@/app/actions/admin";
import { Flash, PageTitle, Status } from "@/components/app/ui";
import Uploader from "@/components/app/Uploader";
import type { Area } from "./area";

export const metadata: Metadata = { title: "Brochures" };
const daysAgo = (n: number) => new Date(Date.now() - n * 864e5).toISOString();

// One brochure PDF per course. Visitors get it only after giving name, phone, email and college.
export async function Brochures({ searchParams, base }: { searchParams: Promise<{ ok?: string; error?: string }>; base: Area }) {
  const { profile } = await requireEditor(base);
  const sp = await searchParams;
  const sb = await createClient();
  const { data: courses } = await sb.from("courses").select("id, title, slug, published, syllabus_pdf_url").order("sort_order");
  // download counts only (no personal data), so managers can see them too
  const d30 = daysAgo(30);
  const { data: dl } = await createAdminClient().from("enquiries").select("course_id, created_at").eq("source", "syllabus");
  const count = (id: string, since?: string) => (dl ?? []).filter((d) => d.course_id === id && (!since || d.created_at >= since)).length;
  const admin = profile.role === "admin";
  return (
    <>
      <PageTitle title="Brochures" sub="Upload a PDF brochure for each course. On the website, “Download brochure” first asks for name, phone, email and college, and every download becomes a lead." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="space-y-4">
        {(courses ?? []).map((c) => (
          <form key={c.id} action={saveBrochure} className="card grid items-end gap-4 lg:grid-cols-[1.3fr_1.2fr_auto_auto]">
            <input type="hidden" name="base" value={base} /><input type="hidden" name="id" value={c.id} />
            <div>
              <p className="font-semibold text-navy">{c.title} {c.published ? null : <Status s="draft" />}</p>
              <p className="mt-1 text-sm">{c.syllabus_pdf_url
                ? <><a className="text-brand-600 underline" href={c.syllabus_pdf_url} target="_blank" rel="noopener">View current brochure</a> · <label className="inline-flex items-center gap-1 text-red-600"><input type="checkbox" name="remove" /> remove</label></>
                : <span className="text-amber-700">No brochure yet — visitors get the auto-generated syllabus page instead.</span>}</p>
              <p className="muted mt-1 text-sm">{count(c.id)} download{count(c.id) === 1 ? "" : "s"} · {count(c.id, d30)} in the last 30 days
                {admin && count(c.id) ? <> · <a className="underline" href={`/admin/enquiries?view=list&source=syllabus&course=${c.id}`}>See who downloaded</a></> : null}</p>
            </div>
            <Uploader bucket="public-media" folder="brochures" name="pdf" accept="application/pdf" label={c.syllabus_pdf_url ? "Replace PDF" : "Upload PDF"} />
            <a className="btn-ghost" href={`/courses/${c.slug}#syllabus`} target="_blank" rel="noopener">Preview</a>
            <button className="btn">Save</button>
          </form>
        ))}
      </div>
    </>
  );
}
