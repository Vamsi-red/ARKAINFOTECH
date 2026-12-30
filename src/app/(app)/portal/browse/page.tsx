import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getCourses, getTracks } from "@/lib/catalog";
import { PageTitle, inr } from "@/components/app/ui";

export const metadata: Metadata = { title: "Browse courses" };

export default async function Browse() {
  const { profile } = await requireStudent();
  const sb = await createClient();
  const [courses, tracks, { data: mine }] = await Promise.all([
    getCourses(), getTracks(),
    sb.from("enrolments").select("course_id").eq("student_id", profile.id).eq("status", "active"),
  ]);
  const owned = new Set((mine ?? []).map((m) => m.course_id));
  // tracks are the course categories; a course whose track was deleted still shows, under "More courses"
  const groups = [...tracks.map((t) => ({ key: t.slug, name: t.name, lede: t.lede, list: courses.filter((c) => c.track === t.slug) })),
    { key: "_", name: "More courses", lede: "", list: courses.filter((c) => !tracks.some((t) => t.slug === c.track)) }].filter((g) => g.list.length);
  return (
    <>
      <PageTitle title="Browse courses" sub="Buy online with Razorpay. Access starts as soon as your payment succeeds." />
      <form action="/portal/browse/compare">
        {groups.map((g) => (
          <section key={g.key} className="mb-8" aria-labelledby={`t-${g.key}`}>
            <h2 id={`t-${g.key}`} className="text-lg font-bold text-navy">{g.name}</h2>{g.lede ? <p className="muted mb-3">{g.lede}</p> : <div className="mb-3" />}
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{g.list.map((c) => (
              <div key={c.id} className="card flex flex-col overflow-hidden p-0">
                {c.image_url ? <img src={c.image_url.replace(/w=\d+/, "w=700")} alt="" className="aspect-[16/9] w-full object-cover" /> : null}
                <div className="flex flex-1 flex-col p-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">{c.mode}{c.duration ? ` · ${c.duration}` : ""}</p>
                  <p className="mt-1 font-semibold text-navy">{c.title}</p><p className="muted mt-1 flex-1">{c.summary}</p>
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <p><b className="text-lg">{inr(c.fee)}</b>{c.original_fee && c.original_fee > c.fee ? <s className="ml-2 text-sm text-slate-400">{inr(c.original_fee)}</s> : null}</p>
                    {owned.has(c.id) ? <a className="btn-ghost" href={`/portal/courses/${c.slug}`}>Open</a> : <a className="btn" href={`/checkout/${c.slug}`}>Buy now</a>}
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3 text-sm">
                    <a className="text-slate-500 underline" href={`/courses/${c.slug}`}>Full details & syllabus</a>
                    <label className="flex items-center gap-1.5 font-medium text-navy"><input type="checkbox" name="c" value={c.slug} /> Compare</label></div>
                </div>
              </div>
            ))}</div>
          </section>
        ))}
        {courses.length > 1 ? <div className="card sticky bottom-[calc(var(--tabbar,0px)+16px)] flex flex-wrap items-center justify-between gap-3 py-3 shadow-lg">
          <p className="muted">Tick two or three courses to see fees, duration, skills and syllabus side by side.</p><button className="btn">Compare</button></div> : null}
      </form>
    </>
  );
}
