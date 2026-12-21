import Confirm from "@/components/app/Confirm";
import PublishBlocked from "./PublishBlocked";
import { parseMissing } from "@/lib/publish-check";
import Uploader from "@/components/app/Uploader";
import Reorder from "./Reorder";
import type { Metadata } from "next";
import { requireEditor } from "@/lib/auth";
import type { Area } from "./area";
import { createClient } from "@/lib/supabase/server";
import { deleteTrack, saveTrack, setPublished } from "@/app/actions/admin";
import { BRANCHES, branchOf } from "@/lib/branches";
import { Flash, PageTitle, Status, inr } from "@/components/app/ui";

export const metadata: Metadata = { title: "Courses" };

export async function CoursesList({ searchParams, base }: { searchParams: Promise<{ ok?: string; error?: string; blocked?: string; missing?: string }>; base: Area }) {
  await requireEditor(base);
  const sp = await searchParams;
  const sb = await createClient();
  const [{ data: courses }, { data: tracks }, { data: enrol }] = await Promise.all([
    sb.from("courses").select("*").order("sort_order"), sb.from("tracks").select("*").order("sort_order"),
    sb.from("enrolments").select("course_id").eq("status", "active"),
  ]);
  const students = (id: string) => (enrol ?? []).filter((e) => e.course_id === id).length;
  return (
    <>
      <PageTitle title="Courses & tracks" sub={<>Fees, duration, syllabus, resources and publishing. <a className="underline" href="#tracks">Jump to tracks ↓</a></>}><a className="btn" href={`${base}/courses/new`}>+ New course</a></PageTitle>
      <Flash ok={sp.ok} error={sp.error} />
      {(() => { const c = (courses ?? []).find((x) => x.id === sp.blocked); return c ? <PublishBlocked base={base} course={c} missing={parseMissing(sp.missing)} closeHref={`${base}/courses`} /> : null; })()}
      <div className="card mb-10 overflow-x-auto p-0"><table className="table">
        <thead><tr><th>Course</th><th>Track</th><th>Fee</th><th>Duration</th><th>Students</th><th>Status</th><th></th></tr></thead>
        <tbody>{(courses ?? []).map((c) => (
          <tr key={c.id}>
            <td><a className="font-semibold text-navy underline-offset-4 hover:underline" href={`${base}/courses/${c.id}`}>{c.title}</a><p className="muted">/courses/{c.slug}</p></td>
            <td>{tracks?.find((t) => t.slug === c.track)?.name}</td>
            <td>{inr(c.fee)}{c.original_fee ? <s className="ml-1 text-xs text-slate-400">{inr(c.original_fee)}</s> : null}</td>
            <td>{c.duration || "-"}</td><td>{students(c.id)}</td>
            <td><Status s={c.published ? "published" : "draft"} /></td>
            <td className="whitespace-nowrap"><a className="mr-3 text-sm text-brand-600 underline" href={`${base}/courses/${c.id}`}>Edit</a>
              <form action={setPublished} className="inline"><input type="hidden" name="base" value={base} /><input type="hidden" name="id" value={c.id} /><input type="hidden" name="published" value={String(!c.published)} />
                <button className="text-sm text-slate-600 underline">{c.published ? "Unpublish" : "Publish"}</button></form></td>
          </tr>
        ))}</tbody></table></div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Reorder table="courses" base={base} title="Course order on the website" items={(courses ?? []).map((c) => ({ id: c.id, label: c.title, sub: c.published ? undefined : "draft" }))} />
        <Reorder table="tracks" base={base} title="Track order (menu & home)" items={(tracks ?? []).map((t) => ({ id: t.slug, label: t.name }))} />
      </div>
      <h2 id="tracks" className="mb-3 scroll-mt-6 text-lg font-bold text-navy">Tracks</h2>
      <p className="muted mb-4">Tracks group your courses (e.g. Data Science, DevOps). Each one gets its own page (e.g. /data-science) and website menu entry, and appears in the Track list on the course form. Fill the empty card to add a new track.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        {[...(tracks ?? []), null].map((t, i) => (
          <div key={t?.slug ?? "new"} className="card">
          <form action={saveTrack} className="grid gap-3 sm:grid-cols-2"><input type="hidden" name="base" value={base} />
            <p className="font-semibold text-navy sm:col-span-2">{t ? t.name : "Add a track"}</p>
            <input className="input" name="name" defaultValue={t?.name} placeholder="Name" required aria-label="Track name" />
            <input className="input" name="slug" defaultValue={t?.slug} placeholder="slug (auto)" readOnly={!!t} aria-label="Track slug" />
            <label className="sm:col-span-2 text-sm">Branch (groups domains on the registration form)
              <select className="input mt-1" name="branch" defaultValue={branchOf(t?.branch)}>{BRANCHES.map((b) => <option key={b}>{b}</option>)}</select></label>
            <textarea className="input sm:col-span-2" name="lede" defaultValue={t?.lede} placeholder="One-line description" aria-label="Description" />
            <span className="sm:col-span-2">{t?.image_url ? <img src={t.image_url} alt="" className="mb-2 h-16 w-28 rounded-lg object-cover ring-1 ring-line" /> : null}<Uploader bucket="public-media" folder="tracks" name="image_url" accept="image/png,image/jpeg,image/webp,image/avif" label={t?.image_url ? "Replace image" : "Image"} current={t?.image_url} link /></span>
            <input type="hidden" name="sort_order" value={t?.sort_order ?? i + 1} />
            <button className="btn sm:col-span-2 sm:w-fit">{t ? "Save track" : "Add track"}</button>
          </form>
          {t ? (() => {
            const used = (courses ?? []).filter((c) => c.track === t.slug).length;
            return used ? <p className="muted mt-3 text-xs">Used by {used} course{used === 1 ? "" : "s"}. Move {used === 1 ? "it" : "them"} to another track to delete this one.</p>
              : <form action={deleteTrack} className="mt-3"><input type="hidden" name="base" value={base} /><input type="hidden" name="slug" value={t.slug} />
                  <Confirm message={`Delete the “${t.name}” track? Its page (/${t.slug}) and menu entry disappear from the website.`} className="text-sm text-red-600 underline">Delete track</Confirm></form>;
          })() : null}
          </div>
        ))}
      </div>
    </>
  );
}
