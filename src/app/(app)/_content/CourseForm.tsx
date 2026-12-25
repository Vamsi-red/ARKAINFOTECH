import UnsavedGuard from "@/components/app/UnsavedGuard";
import type { Tables } from "@/lib/database.types";
import { saveCourse } from "@/app/actions/admin";
import Uploader from "@/components/app/Uploader";
import type { Area } from "./area";

type Course = Tables<"courses">;
type Module = { title: string; description: string };

function F({ label, children, wide, id }: { label: string; children: React.ReactNode; wide?: boolean; id?: string }) {
  return <label id={id} className={`block scroll-mt-24 ${wide ? "sm:col-span-2" : ""}`}><span className="label">{label}</span>{children}</label>;
}

export default function CourseForm({ course, tracks, trainers, assigned, base, canPublish }: { canPublish: boolean; course?: Course; tracks: Tables<"tracks">[]; trainers: Tables<"trainers">[]; assigned: string[]; base: Area }) {
  const syllabus = ((course?.syllabus ?? []) as Module[]).map((m) => (m.description ? `${m.title}: ${m.description}` : m.title)).join("\n");
  return (
    <form action={saveCourse} className="card grid gap-5 sm:grid-cols-2"><input type="hidden" name="base" value={base} /><UnsavedGuard />
      {course ? <input type="hidden" name="id" value={course.id} /> : null}
      <F label="Course title *" wide><input className="input" name="title" required defaultValue={course?.title} maxLength={160} /></F>
      <F label="URL slug (auto from title if empty)"><input className="input" name="slug" defaultValue={course?.slug} pattern="[a-z0-9\-]+" placeholder="data-science-self-paced" /></F>
      <F label="Track *"><select className="input" name="track" required defaultValue={course?.track}>{tracks.map((t) => <option key={t.slug} value={t.slug}>{t.name}</option>)}</select>
        <a className="mt-1 inline-block text-xs text-brand-600 underline" href={`${base}/courses#tracks`} target="_blank" rel="noopener">Add or edit tracks</a></F>
      <F label="Mode *"><input className="input" name="mode" required defaultValue={course?.mode ?? "Self-Paced"} list="modes" /><datalist id="modes"><option value="Self-Paced" /><option value="Mentor-Led" /></datalist></F>
      <F id="f-duration" label="Duration (e.g. 8 weeks)"><input className="input" name="duration" defaultValue={course?.duration} maxLength={80} /></F>
      <F label="Fee in ₹ (what students pay) *"><input className="input" name="fee" type="number" min={0} step={1} required defaultValue={course?.fee} /></F>
      <F label="Original fee in ₹ (shown struck out, optional)"><input className="input" name="original_fee" type="number" min={0} step={1} defaultValue={course?.original_fee ?? ""} /></F>
      <F label="Access, in months (blank = lifetime)"><input className="input" name="validity_months" type="number" min={1} max={60} step={1} defaultValue={course?.validity_months ?? ""} placeholder="Lifetime" />
        <span className="muted mt-1 block text-xs">Counts from the day a student is enrolled. Changing it affects new enrolments only.</span></F>
      <F label="Renewal fee in ₹, before GST (optional)"><input className="input" name="renewal_fee" type="number" min={1} step={1} defaultValue={course?.renewal_fee ?? ""} placeholder="No online renewal" />
        <span className="muted mt-1 block text-xs">When access ends, students pay this online for another {course?.validity_months ?? "set number of"} months. Blank: they ask us to extend.</span></F>
      <F label="Short summary" wide><input className="input" name="summary" defaultValue={course?.summary} maxLength={400} /></F>
      <F label="Description (blank line = new paragraph)" wide><textarea className="input min-h-36" name="description" defaultValue={course?.description} maxLength={8000} /></F>
      <F id="f-syllabus" label="Syllabus: one module per line, as “Module: what it covers”" wide><textarea className="input min-h-40 font-mono text-xs" name="syllabus" defaultValue={syllabus} /></F>
      <F label="Google title (optional, up to 70 characters; defaults to the course title)" wide><input className="input" name="seo_title" maxLength={70} defaultValue={course?.seo_title ?? ""} placeholder="e.g. DevOps Course with Live Projects & Internship | Arka Infotech" /></F>
      <F label="Google description (optional, up to 170 characters; defaults to the summary)" wide><textarea className="input min-h-16" name="seo_description" maxLength={170} defaultValue={course?.seo_description ?? ""} placeholder="What a student gets, in one or two sentences. Shown under the link on Google and when shared on WhatsApp." /></F>
      <F label="Free sample lesson link (YouTube/Drive, optional, given with the brochure)" wide><input className="input" name="sample_url" type="url" defaultValue={course?.sample_url ?? ""} placeholder="https://…" /></F>
      <F label="Skills (comma separated)"><input className="input" name="skills" defaultValue={course?.skills.join(", ")} /></F>
      <F label="Included (comma separated)"><input className="input" name="included" defaultValue={(course?.included ?? ["Practical learning", "Live projects", "Certification"]).join(", ")} /></F>
      <div>
        <span id="f-brochure" className="block scroll-mt-24" />
        <Uploader bucket="public-media" folder="syllabus" name="syllabus_pdf_url" accept="application/pdf" label="Brochure PDF, given after visitors fill in their details (upload replaces the current one)" current={course?.syllabus_pdf_url} />
        {course?.syllabus_pdf_url ? <span className="mt-2 flex items-center gap-3 text-sm"><a className="text-brand-600 underline" href={course.syllabus_pdf_url} target="_blank" rel="noopener">Current PDF</a><label className="flex items-center gap-1 text-red-600"><input type="checkbox" name="remove_pdf" /> remove</label></span> : null}
      </div>
      <div>
        <Uploader bucket="public-media" folder="courses" name="image_upload" accept="image/png,image/jpeg,image/webp,image/avif" label="Course image: upload, or paste a URL below" />
        <input className="input mt-2" name="image_url" type="url" defaultValue={course?.image_url ?? ""} placeholder="https://…" aria-label="Image URL" />
      </div>
      <span id="f-trainer" className="block scroll-mt-24 sm:col-span-2" />{trainers.length ? <fieldset className="sm:col-span-2"><legend className="label">Trainers on this course</legend><div className="flex flex-wrap gap-4">
        {trainers.map((t) => <label key={t.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="trainers" value={t.id} defaultChecked={assigned.includes(t.id)} /> {t.name}</label>)}</div></fieldset> : null}
      <F label="Sort order (lower shows first)"><input className="input" name="sort_order" type="number" defaultValue={course?.sort_order ?? 0} /></F>
      {canPublish ? <label className="flex items-center gap-2 self-end text-sm font-semibold"><input type="checkbox" name="published" defaultChecked={course?.published ?? false} className="h-4 w-4" /> Published (visible on the website and buyable)</label>
        : <p className="muted self-end text-sm">An admin puts courses on the website: save it, then send it for approval at the top of its page.</p>}
      <div className="sm:col-span-2"><button className="btn">{course ? "Save course" : "Create course"}</button></div>
    </form>
  );
}
