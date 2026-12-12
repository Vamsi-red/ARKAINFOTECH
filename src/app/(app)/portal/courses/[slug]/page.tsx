import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageTitle } from "@/components/app/ui";
import type { Module } from "@/lib/catalog";

export const metadata: Metadata = { title: "Course" };

export default async function CourseRoom({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { profile } = await requireStudent(`/portal/courses/${slug}`);
  const sb = await createClient();
  const { data: course } = await sb.from("courses").select("*").eq("slug", slug).maybeSingle();
  if (!course) notFound();
  const { data: enrolment } = await sb.from("enrolments").select("id, certificate_code").eq("course_id", course.id).eq("student_id", profile.id).eq("status", "active").maybeSingle();
  const preview = !enrolment && (profile.role === "admin" || profile.role === "manager"); // staff "view as student"
  if (!enrolment && !preview) {
    return (
      <div className="card max-w-xl"><h1 className="h1">{course.title}</h1><p className="muted mt-2">You are not enrolled in this course yet.</p>
        <div className="mt-5 flex gap-3"><a className="btn" href={`/checkout/${course.slug}`}>Buy this course</a><a className="btn-ghost" href={`/courses/${course.slug}`}>Course details</a></div></div>
    );
  }
  const { data: resources } = await sb.from("course_resources").select("*").eq("course_id", course.id).order("sort_order");
  // private files: short-lived signed links (RLS on storage checks the enrolment again)
  const files = (resources ?? []).filter((r) => r.file_path).map((r) => r.file_path!);
  const signed = files.length ? (await sb.storage.from("course-files").createSignedUrls(files, 3600)).data ?? [] : [];
  const fileUrl = (p: string) => signed.find((s) => s.path === p)?.signedUrl;
  const modules = (Array.isArray(course.syllabus) ? course.syllabus : []) as Module[];
  const ICON: Record<string, string> = { link: "🔗", video: "▶", file: "📄", note: "📝" };
  return (
    <>
      <PageTitle title={course.title} sub={`${course.mode}${course.duration ? ` · ${course.duration}` : ""}`}>
        <a className="btn-ghost" href={`/courses/${course.slug}`}>Public course page</a>
      </PageTitle>
      {preview ? <p className="mb-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">Student view preview — this is what enrolled students see{course.published ? "" : " (course is still a draft)"}. <a className="underline" href={`/${profile.role}/courses/${course.id}`}>Back to editing</a></p> : null}
      {enrolment?.certificate_code ? <p className="mb-6 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-emerald-200">🎓 You have completed this course. <a className="font-semibold underline" href={`/certificate/${enrolment.certificate_code}`} target="_blank" rel="noopener">View &amp; share your certificate</a></p> : null}
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <section className="card">
          <h2 className="mb-4 text-lg font-bold text-navy">Learning resources</h2>
          {resources?.length ? (
            <ul className="divide-y divide-line">{resources.map((r) => {
              const href = r.file_path ? fileUrl(r.file_path) : r.url;
              return (
                <li key={r.id} className="py-3">
                  <div className="flex items-start gap-3"><span className="mt-0.5 w-5 text-center" aria-hidden="true">{ICON[r.kind]}</span>
                    <div className="min-w-0 flex-1"><p className="font-semibold">{href ? <a className="text-navy underline decoration-line underline-offset-4 hover:decoration-brand" href={href} target="_blank" rel="noopener">{r.title}</a> : r.title}</p>
                      {r.body ? <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{r.body}</p> : null}</div></div>
                </li>
              );
            })}</ul>
          ) : <p className="muted">Your trainer will add class links, recordings and materials here. For anything urgent, message us on WhatsApp.</p>}
        </section>
        <section className="card">
          <h2 className="mb-4 text-lg font-bold text-navy">Syllabus</h2>
          <ol className="space-y-3">{modules.map((m, i) => (
            <li key={m.title} className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-mist text-xs font-bold text-navy">{i + 1}</span>
              <div><p className="font-semibold">{m.title}</p><p className="text-sm text-slate-600">{m.description}</p></div></li>
          ))}</ol>
          {course.syllabus_pdf_url ? <a className="btn-ghost mt-5" href={course.syllabus_pdf_url} target="_blank" rel="noopener">Download brochure (PDF)</a> : null}
        </section>
      </div>
    </>
  );
}
