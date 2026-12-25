import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { lessonsOf } from "@/lib/lessons";
import { accessOpen, clock } from "@/lib/lms-core";
import { todayIST } from "@/lib/enquiry-query";
import { deleteNote } from "@/app/actions/student";
import { PageTitle } from "@/components/app/ui";

export const metadata: Metadata = { title: "My notes" };

// Everything a student saved in one course, for revision: bookmarked lessons, then notes lesson by lesson.
export default async function Notes({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { profile } = await requireStudent(`/portal/courses/${slug}/notes`);
  const sb = await createClient();
  const { data: course } = await sb.from("courses").select("id, title").eq("slug", slug).maybeSingle();
  if (!course) notFound();
  const { data: e } = await sb.from("enrolments").select("batch_id, access_until").eq("course_id", course.id).eq("student_id", profile.id).eq("status", "active").maybeSingle();
  if (!e) notFound();
  if (!accessOpen(e.access_until, todayIST())) redirect(`/portal/courses/${slug}`); // access ended: the course page offers renewal
  const [{ lessons }, { data: notes }, { data: marks }] = await Promise.all([
    lessonsOf(sb, course.id, e.batch_id),
    sb.from("lesson_notes").select("id, lesson, body, at_second").eq("student_id", profile.id).eq("course_id", course.id).order("at_second", { nullsFirst: false }).order("created_at"),
    sb.from("lesson_progress").select("lesson").eq("student_id", profile.id).eq("course_id", course.id).eq("bookmarked", true),
  ]);
  const watch = (lesson: string, t?: number | null) => `/portal/courses/${slug}/watch?v=${lesson}${t != null ? `&t=${t}` : ""}`;
  const here = `/portal/courses/${slug}/notes`;
  const starred = lessons.filter((l) => (marks ?? []).some((m) => m.lesson === l.key));
  const withNotes = lessons.filter((l) => (notes ?? []).some((n) => n.lesson === l.key));
  return (
    <>
      <p className="mb-2"><a className="text-sm underline" href={`/portal/courses/${slug}`}>← {course.title}</a></p>
      <PageTitle title="My notes" sub="Bookmarked lessons and your notes in this course. Only you can see them." />
      <section className="card mb-6"><h2 className="mb-2 font-bold text-navy">★ Bookmarked lessons</h2>
        {starred.length ? <ul className="divide-y divide-line">{starred.map((l) => <li key={l.key} className="py-2 text-sm"><a className="font-semibold text-navy underline" href={watch(l.key)}>{l.title}</a>{l.module ? <span className="text-slate-500"> · {l.module}</span> : null}</li>)}</ul>
          : <p className="muted text-sm">None yet. Use ☆ Bookmark on a lesson to keep it here.</p>}
      </section>
      {withNotes.length ? withNotes.map((l) => (
        <section key={l.key} className="card mb-4"><h2 className="font-bold text-navy"><a className="underline" href={watch(l.key)}>{l.title}</a></h2>{l.module ? <p className="muted text-xs">{l.module}</p> : null}
          <ul className="mt-3 space-y-2">{(notes ?? []).filter((n) => n.lesson === l.key).map((n) => (
            <li key={n.id} className="flex items-start justify-between gap-3 rounded-lg bg-mist/60 p-3 text-sm">
              <p className="min-w-0 whitespace-pre-line">{n.at_second !== null ? <a className="mr-2 font-mono text-xs font-semibold text-brand-600 underline" href={watch(l.key, n.at_second)}>{clock(n.at_second)}</a> : null}{n.body}</p>
              <form action={deleteNote}><input type="hidden" name="id" value={n.id} /><input type="hidden" name="back" value={here} /><button className="text-xs text-slate-500 underline">Delete</button></form></li>))}</ul>
        </section>)) : <p className="card muted">No notes yet. Write them under a lesson&apos;s video while you watch.</p>}
    </>
  );
}
