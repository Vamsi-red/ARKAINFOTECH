import type { Metadata } from "next";
import FeeStatus from "@/app/(app)/portal/FeeStatus";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { accessOpen } from "@/lib/lms-core";
import { todayIST } from "@/lib/enquiry-query";
import { Empty, PageTitle, day } from "@/components/app/ui";
import { batchProgress } from "@/lib/progress";
import { lockedCourses } from "@/lib/register";
import LockedCourses from "../LockedCourses";

export const metadata: Metadata = { title: "My courses" };

export default async function MyCourses() {
  const { profile } = await requireStudent();
  const locked = await lockedCourses(profile.id);
  const sb = await createClient();
  const { data } = await sb.from("enrolments").select("*, courses(*)").eq("student_id", profile.id).eq("status", "active").order("created_at", { ascending: false });
  // progress per course (only for courses in a batch: that's where classes and assignments live)
  const prog = new Map(await Promise.all((data ?? []).filter((e) => e.batch_id).map(async (e) => [e.id, (await batchProgress(sb, e.batch_id!, [profile.id])).progress.get(profile.id)] as const)));
  return (
    <>
      <PageTitle title="My courses" sub="Your courses and how far along you are. Open a course for attendance, assignments and classes."><a className="btn-ghost" href="/portal/browse">Browse more courses</a></PageTitle>
      <FeeStatus studentId={profile.id} />
      <LockedCourses locked={locked} />
      {data?.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{data.map((e) => e.courses && (
          <a key={e.id} href={`/portal/courses/${e.courses.slug}`} className="card overflow-hidden p-0 transition hover:ring-brand">
            {e.courses.image_url ? <img src={e.courses.image_url.replace(/w=\d+/, "w=700")} alt="" className="aspect-[16/9] w-full object-cover" /> : null}
            <div className="p-5"><p className="text-xs font-semibold uppercase tracking-wide text-brand-600">{e.courses.mode}</p>
              <p className="mt-1 font-semibold text-navy">{e.courses.title}</p><p className="muted mt-1">Enrolled {day(e.created_at)} · {e.source === "manual" ? "Added by Arka" : "Purchased online"}</p>
              {(() => { const p = prog.get(e.id); return p && !e.completed_at ? (
                <div className="mt-3">
                  <div className="h-2 rounded-full bg-mist" role="progressbar" aria-valuenow={p.completion} aria-valuemin={0} aria-valuemax={100} aria-label="Course progress"><div className="h-2 rounded-full bg-brand" style={{ width: `${p.completion}%` }} /></div>
                  <p className="mt-1 text-xs text-slate-600">{p.completion}% complete · attendance {p.attendance === null ? "-" : `${p.attendance}%`} · assignments {p.approved}/{p.total}</p>
                </div>) : null; })()}
              {e.completed_at ? <p className="pill mt-3 bg-emerald-50 text-emerald-700">Completed: open for your certificate</p> : null}
              {e.access_until ? (accessOpen(e.access_until, todayIST()) ? <p className="muted mt-2 text-xs">Access until {day(e.access_until + "T12:00:00+05:30")}</p> : <p className="pill mt-3 bg-amber-50 text-amber-800">Access ended: open to renew</p>) : null}</div>
          </a>
        ))}</div>
      ) : locked.length ? null : <Empty>No courses yet. <a className="font-semibold text-brand-600 underline" href="/portal/browse">Browse courses</a></Empty>}
    </>
  );
}
