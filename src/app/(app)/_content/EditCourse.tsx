import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireEditor } from "@/lib/auth";
import type { Area } from "./area";
import { createClient } from "@/lib/supabase/server";
import { addResource, deleteBatch, deleteCourse, deleteResource, saveBatch, setPublished, updateResource } from "@/app/actions/admin";
import { Flash, PageTitle } from "@/components/app/ui";
import Review, { ReviewPill } from "./Review";
import Confirm from "@/components/app/Confirm";
import CourseForm from "./CourseForm";
import Uploader from "@/components/app/Uploader";
import Flashcards, { Captions, PracticeProblems, SkillQuestions } from "./Flashcards";
import { ownPlayer } from "@/lib/video";
import { bunnyOn } from "@/lib/bunny";
import VideoUpload from "@/components/app/VideoUpload";

export const metadata: Metadata = { title: "Edit course" };

export async function EditCourse({ params, searchParams, base }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }>; base: Area }) {
  const { profile } = await requireEditor(base);
  const isAdmin = profile.role === "admin";
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sb = await createClient();
  const [{ data: course }, { data: tracks }, { data: trainers }, { data: assigned }, { data: resources }, { data: batches }, { data: batchEnrol }] = await Promise.all([
    sb.from("courses").select("*").eq("id", id).maybeSingle(), sb.from("tracks").select("*").order("sort_order"),
    sb.from("trainers").select("*").order("sort_order"), sb.from("course_trainers").select("trainer_id").eq("course_id", id),
    sb.from("course_resources").select("*").eq("course_id", id).order("sort_order"),
    sb.from("batches").select("*").eq("course_id", id).order("starts_on"),
    sb.from("enrolments").select("batch_id").eq("course_id", id).eq("status", "active").not("batch_id", "is", null),
  ]);
  const taken = (b: string) => (batchEnrol ?? []).filter((e) => e.batch_id === b).length;
  if (!course) notFound();
  const own = (resources ?? []).filter((r) => r.kind === "video" && ownPlayer(r)).map((r) => r.id);
  const subs = new Set(own.length ? ((await sb.from("lesson_captions").select("resource_id").in("resource_id", own)).data ?? []).map((c) => c.resource_id) : []);
  const by = isAdmin && course.review_by ? (await sb.from("profiles").select("full_name").eq("id", course.review_by).maybeSingle()).data?.full_name : null;
  return (
    <>
      <PageTitle title={course.title} sub={<><a className="underline" href={`${base}/courses`}>← All courses</a> · <ReviewPill row={course} /></>}>
        <a className="btn-ghost" href={`/courses/${course.slug}`} target="_blank" rel="noopener">{course.published ? "View on website" : "Preview draft"}</a>
        <a className="btn-ghost" href={`/portal/courses/${course.slug}`} target="_blank" rel="noopener">View as student</a>
        {course.published || (isAdmin && !course.review_at) ? <form action={setPublished}><input type="hidden" name="base" value={base} /><input type="hidden" name="id" value={course.id} /><input type="hidden" name="published" value={String(!course.published)} /><input type="hidden" name="back" value={`${base}/courses/${course.id}`} />
          <button className="btn">{course.published ? "Unpublish" : "Publish"}</button></form> : null}
      </PageTitle>
      <Flash ok={sp.ok} error={sp.error} />
      <Review kind="course" row={course} base={base} isAdmin={isAdmin} by={by} />
      <CourseForm base={base} canPublish={isAdmin || course.published} course={course} tracks={tracks ?? []} trainers={trainers ?? []} assigned={(assigned ?? []).map((a) => a.trainer_id)} />

      <section id="batches" className="mt-10">
        <h2 className="mb-1 text-lg font-bold text-navy">Batches</h2>
        <p className="muted mb-4">Upcoming batches show on the course page with seats left, and students pick one at checkout. Leave seats empty for unlimited.</p>
        <div className="space-y-3">
          {[...(batches ?? []), null].map((b) => (
            <div key={b?.id ?? "new"} className="card">
              <form action={saveBatch} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1.4fr_.7fr_auto_auto] lg:items-end"><input type="hidden" name="base" value={base} />
                <input type="hidden" name="course_id" value={course.id} />{b ? <input type="hidden" name="id" value={b.id} /> : null}
                <label className="block"><span className="label">{b ? "Batch" : "New batch"}</span><input className="input" name="name" defaultValue={b?.name} placeholder="January weekend batch" required /></label>
                <label className="block"><span className="label">Starts</span><input className="input" name="starts_on" type="date" defaultValue={b?.starts_on} required /></label>
                <label className="block"><span className="label">Schedule</span><input className="input" name="schedule" defaultValue={b?.schedule} placeholder="Sat & Sun, 10am to 1pm IST" /></label>
                <label className="block"><span className="label">Seats</span><input className="input" name="seats" type="number" min={1} defaultValue={b?.seats ?? ""} placeholder="∞" /></label>
                <label className="flex items-center gap-2 pb-2.5 text-sm"><input type="checkbox" name="published" defaultChecked={b?.published ?? true} /> Show</label>
                <button className="btn">{b ? "Save" : "Add batch"}</button>
              </form>
              {b ? <div className="mt-2 flex items-center justify-between text-sm text-slate-500"><span>{taken(b.id)} enrolled{b.seats ? ` of ${b.seats}` : ""}</span>
                <form action={deleteBatch}><input type="hidden" name="base" value={base} /><input type="hidden" name="id" value={b.id} /><input type="hidden" name="course_id" value={course.id} /><Confirm message={`Delete “${b.name}”? Enrolled students keep their access.`} className="text-red-600 underline">Delete</Confirm></form></div> : null}
            </div>
          ))}
        </div>
      </section>

      <section id="resources" className="mt-10">
        <h2 className="mb-1 text-lg font-bold text-navy">Learning resources</h2>
        <p className="muted mb-4">Only enrolled students see these, in their portal. Files are private and opened with short-lived links.</p>
        <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
          <div className="card p-0">{resources?.length ? <ul className="divide-y divide-line">{resources.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-4 px-5 py-3">
              <div className="min-w-0"><p className="font-semibold">{r.title} <span className="pill ml-1 bg-mist text-slate-600">{r.kind}</span></p>
                <p className="muted break-all">{r.bunny_id ? "Uploaded video" : r.url ?? r.file_path ?? r.body}</p>
                <form action={updateResource} className="mt-2 flex flex-wrap items-center gap-2"><input type="hidden" name="base" value={base} /><input type="hidden" name="id" value={r.id} /><input type="hidden" name="course_id" value={course.id} />
                  <input className="input !h-8 w-56 text-sm" name="module" list="modules" defaultValue={r.module ?? ""} placeholder="Module" aria-label={`Module of ${r.title}`} maxLength={120} />
                  <input className="input !h-8 w-20 text-sm" name="sort_order" type="number" defaultValue={r.sort_order} aria-label={`Order of ${r.title}`} />
                  <button className="text-xs underline">Save</button>
                  {r.kind === "video" ? <details className="basis-full"><summary className="cursor-pointer text-xs text-slate-600">{r.summary ? "Key points (edit)" : "Add key points"}</summary>
                    <textarea className="input mt-1 min-h-20 text-sm" name="summary" maxLength={3000} defaultValue={r.summary ?? ""} placeholder="The main points of this lesson, one per line. Shown under the video and in revision mode." aria-label={`Key points of ${r.title}`} /></details> : null}</form>
                {own.includes(r.id) ? <Captions id={r.id} on={subs.has(r.id)} back={`${base}/courses/${course.id}#resources`} /> : null}</div>
              <form action={deleteResource}><input type="hidden" name="base" value={base} /><input type="hidden" name="id" value={r.id} /><input type="hidden" name="course_id" value={course.id} />
                <Confirm message="Remove this resource?" className="text-sm text-red-600 underline">Remove</Confirm></form>
            </li>))}</ul> : <p className="muted p-5">No resources yet.</p>}</div>
          <form action={addResource} className="card space-y-3"><input type="hidden" name="base" value={base} />
            <input type="hidden" name="course_id" value={course.id} />
            <p className="font-semibold text-navy">Add a resource</p>
            <input className="input" name="title" placeholder="Title (e.g. Week 1 live class)" required aria-label="Title" />
            <select className="input" name="kind" aria-label="Type"><option value="link">Link (class link, docs)</option><option value="video">Video (link or upload)</option><option value="file">File upload (PDF, slides, dataset)</option><option value="note">Note (text only)</option></select>
            <input className="input" name="url" type="url" placeholder="https://… (for links and videos)" aria-label="URL" />
            {bunnyOn() ? <VideoUpload label="Or upload a video file (for the video type)" /> : null}
            <Uploader bucket="course-files" folder={course.id} name="file_path" accept="*/*" label="File (for the file upload type)" />
            <textarea className="input" name="body" placeholder="Description or note (optional)" aria-label="Note" />
            <input className="input" name="module" list="modules" maxLength={120} placeholder="Module (e.g. a syllabus module; groups lessons for students)" aria-label="Module" />
            <datalist id="modules">{[...new Set([...(Array.isArray(course.syllabus) ? (course.syllabus as { title?: string }[]).map((m) => m.title ?? "") : []), ...(resources ?? []).map((r) => r.module ?? "")])].filter(Boolean).map((m) => <option key={m} value={m} />)}</datalist>
            <input className="input" name="sort_order" type="number" placeholder="Order (optional)" aria-label="Order" />
            <button className="btn">Add resource</button>
          </form>
        </div>
      </section>

      <Flashcards courseId={course.id} back={`${base}/courses/${course.id}#flashcards`} modules={[...new Set([...(Array.isArray(course.syllabus) ? (course.syllabus as { title?: string }[]).map((m) => m.title ?? "") : []), ...(resources ?? []).map((r) => r.module ?? "")])].filter(Boolean)} />
      <SkillQuestions courseId={course.id} skills={course.skills ?? []} back={`${base}/courses/${course.id}#skill-check`} />
      <PracticeProblems courseId={course.id} back={`${base}/courses/${course.id}#practice`} everyone />

      <section className="mt-10 rounded-2xl border border-red-200 bg-red-50/50 p-5">
        <h2 className="font-bold text-red-800">Delete course</h2>
        <p className="mt-1 text-sm text-red-800/80">Only possible when nobody has bought it. Otherwise unpublish it.</p>
        <form action={deleteCourse} className="mt-3"><input type="hidden" name="base" value={base} /><input type="hidden" name="id" value={course.id} /><Confirm message={`Delete “${course.title}” permanently?`} className="btn-danger">Delete course</Confirm></form>
      </section>
    </>
  );
}
