import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Flash, PageTitle } from "@/components/app/ui";
import ImportForm from "./ImportForm";

export const metadata: Metadata = { title: "Import leads" };

export default async function Import({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const { data: courses } = await (await createClient()).from("courses").select("id, title").order("sort_order");
  return (
    <>
      <PageTitle title="Import leads" sub={<><a className="underline" href="/admin/enquiries?view=list">← Leads</a> · From a college visit sheet, Google Form responses or Excel (save as CSV).</>} />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <ImportForm courses={courses ?? []} />
        <section className="card text-sm">
          <h2 className="mb-2 font-bold text-navy">How it works</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-slate-600">
            <li>The first row must be headings. <b>Name</b> and <b>Phone</b> are required; Email, College, Course and Notes are picked up if present (Google Forms headings like “Mobile Number” work too).</li>
            <li>Phone numbers already in your leads are skipped, so importing the same file twice is safe.</li>
            <li>Course names are matched to your courses (e.g. “DevOps” or “Data Science”).</li>
            <li>If auto-assign is on (Team page), counsellors get the new leads.</li>
            <li>Up to 2,000 rows per file.</li>
          </ul>
        </section>
      </div>
    </>
  );
}
