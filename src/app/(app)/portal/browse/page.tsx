import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageTitle, inr } from "@/components/app/ui";

export const metadata: Metadata = { title: "Browse courses" };

export default async function Browse() {
  const { profile } = await requireStudent();
  const sb = await createClient();
  const [{ data: courses }, { data: mine }] = await Promise.all([
    sb.from("courses").select("*").eq("published", true).order("sort_order"),
    sb.from("enrolments").select("course_id").eq("student_id", profile.id).eq("status", "active"),
  ]);
  const owned = new Set((mine ?? []).map((m) => m.course_id));
  return (
    <>
      <PageTitle title="Browse courses" sub="Buy online with Razorpay. Access starts as soon as your payment succeeds." />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{(courses ?? []).map((c) => (
        <div key={c.id} className="card flex flex-col overflow-hidden p-0">
          {c.image_url ? <img src={c.image_url.replace(/w=\d+/, "w=700")} alt="" className="aspect-[16/9] w-full object-cover" /> : null}
          <div className="flex flex-1 flex-col p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">{c.mode}{c.duration ? ` · ${c.duration}` : ""}</p>
            <p className="mt-1 font-semibold text-navy">{c.title}</p><p className="muted mt-1 flex-1">{c.summary}</p>
            <div className="mt-4 flex items-center justify-between gap-3">
              <p><b className="text-lg">{inr(c.fee)}</b>{c.original_fee && c.original_fee > c.fee ? <s className="ml-2 text-sm text-slate-400">{inr(c.original_fee)}</s> : null}</p>
              {owned.has(c.id) ? <a className="btn-ghost" href={`/portal/courses/${c.slug}`}>Open</a> : <a className="btn" href={`/checkout/${c.slug}`}>Buy now</a>}
            </div>
            <a className="mt-3 text-sm text-slate-500 underline" href={`/courses/${c.slug}`}>Full details & syllabus</a>
          </div>
        </div>
      ))}</div>
    </>
  );
}
