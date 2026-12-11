import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty, PageTitle, day } from "@/components/app/ui";

export const metadata: Metadata = { title: "My courses" };

export default async function MyCourses() {
  const { profile } = await requireStudent();
  const sb = await createClient();
  const { data } = await sb.from("enrolments").select("*, courses(*)").eq("student_id", profile.id).eq("status", "active").order("created_at", { ascending: false });
  return (
    <>
      <PageTitle title="My courses" sub="Courses you have purchased or been enrolled in." />
      {data?.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{data.map((e) => e.courses && (
          <a key={e.id} href={`/portal/courses/${e.courses.slug}`} className="card overflow-hidden p-0 transition hover:ring-brand">
            {e.courses.image_url ? <img src={e.courses.image_url.replace(/w=\d+/, "w=700")} alt="" className="aspect-[16/9] w-full object-cover" /> : null}
            <div className="p-5"><p className="text-xs font-semibold uppercase tracking-wide text-brand-600">{e.courses.mode}</p>
              <p className="mt-1 font-semibold text-navy">{e.courses.title}</p><p className="muted mt-1">Enrolled {day(e.created_at)} · {e.source === "manual" ? "Added by Arka" : "Purchased online"}</p>
              {e.completed_at ? <p className="pill mt-3 bg-emerald-50 text-emerald-700">🎓 Completed — open for your certificate</p> : null}</div>
          </a>
        ))}</div>
      ) : <Empty>No courses yet. <a className="font-semibold text-brand-600 underline" href="/portal/browse">Browse courses</a></Empty>}
    </>
  );
}
