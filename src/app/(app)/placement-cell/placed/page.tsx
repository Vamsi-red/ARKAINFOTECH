import type { Metadata } from "next";
import { requirePlacement } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { deletePlacement, savePlacement } from "@/app/actions/placements";
import { Flash, PageTitle, Stat } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import Uploader from "@/components/app/Uploader";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Placed students" };
type Row = { photo_url: string | null; company_logo_url: string | null; id: string; student_id: string | null; name: string; course_id: string | null; company: string; role: string; kind: string; offer_date: string | null; salary_band: string | null; linkedin_url: string | null; public: boolean };

function Form({ p, students, courses }: { p?: Row; students: { id: string; full_name: string; email: string | null }[]; courses: { id: string; title: string }[] }) {
  return (
    <form action={savePlacement} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {p ? <input type="hidden" name="id" value={p.id} /> : null}
      <label className="block"><span className="label">Student account (optional)</span><select className="input" name="student_id" defaultValue={p?.student_id ?? ""}><option value="">Not linked</option>{students.map((s) => <option key={s.id} value={s.id}>{s.full_name || s.email}</option>)}</select></label>
      <label className="block"><span className="label">Name</span><input className="input" name="name" defaultValue={p?.name} placeholder="Filled from the account if blank" /></label>
      <label className="block"><span className="label">Company</span><input className="input" name="company" required defaultValue={p?.company} /></label>
      <label className="block"><span className="label">Role</span><input className="input" name="role" defaultValue={p?.role} placeholder="e.g. DevOps Engineer" /></label>
      <label className="block"><span className="label">Type</span><select className="input" name="kind" defaultValue={p?.kind ?? "job"}><option value="job">Job</option><option value="internship">Internship</option></select></label>
      <label className="block"><span className="label">Course</span><select className="input" name="course_id" defaultValue={p?.course_id ?? ""}><option value="">-</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      <label className="block"><span className="label">Offer date</span><input className="input" type="date" name="offer_date" defaultValue={p?.offer_date ?? ""} /></label>
      <label className="block"><span className="label">Salary band (private)</span><input className="input" name="salary_band" defaultValue={p?.salary_band ?? ""} placeholder="e.g. 4 to 6 LPA" /></label>
      <span className="block sm:col-span-2">{p?.photo_url ? <img src={p.photo_url} alt="" className="mb-2 h-14 w-14 rounded-full object-cover ring-1 ring-line" /> : null}
        <Uploader bucket="public-media" folder="placements" name="photo_url" accept="image/png,image/jpeg,image/webp,image/avif,image/svg+xml" label={p?.photo_url ? "Replace student photo" : "Student photo (optional)"} current={p?.photo_url} link /></span>
      <span className="block sm:col-span-2">{p?.company_logo_url ? <img src={p.company_logo_url} alt="" className="mb-2 h-10 max-w-32 object-contain" /> : null}
        <Uploader bucket="public-media" folder="logos" name="company_logo_url" accept="image/png,image/jpeg,image/webp,image/avif,image/svg+xml" label={p?.company_logo_url ? "Replace company logo" : "Company logo (optional, PNG or SVG with a transparent background looks best)"} current={p?.company_logo_url} link /></span>
      <label className="block sm:col-span-2"><span className="label">LinkedIn (optional)</span><input className="input" type="url" name="linkedin_url" defaultValue={p?.linkedin_url ?? ""} placeholder="https://linkedin.com/in/…" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="public" defaultChecked={p?.public ?? false} /> Student agreed to be shown on the website</label>
      <div className="self-end"><button className="btn">{p ? "Save" : "Add placement"}</button></div>
    </form>
  );
}

export default async function Placements({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requirePlacement();
  const sp = await searchParams;
  const sb = await createClient();
  const [{ data: rows }, { data: students }, { data: courses }] = await Promise.all([
    sb.from("placements").select("*, courses(title)").order("offer_date", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }),
    createAdminClient().from("profiles").select("id, full_name, email").eq("role", "student").order("full_name").limit(1000), // student names: service key, after the check above
    sb.from("courses").select("id, title").order("sort_order"),
  ]);
  const all = rows ?? [];
  return (
    <>
      <PageTitle title="Placed students" sub={<>Jobs and internships your students got. A placed application adds one here (private until the student agrees to be shown). Those who agreed to be shown appear on the home page and on the public <a className="underline" href="/placements" target="_blank" rel="noopener">Placements page</a>, which (with its menu link) only appears once at least one is shown.</>} />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3">
        <Stat label="Students placed" value={all.length} />
        <Stat label="Jobs · internships" value={`${all.filter((p) => p.kind === "job").length} · ${all.filter((p) => p.kind === "internship").length}`} />
        <Stat label="Companies" value={new Set(all.map((p) => p.company.trim().toLowerCase())).size} hint={`${all.filter((p) => p.public).length} shown on the website`} />
      </div>
      <section className="card mb-6"><h2 className="mb-3 font-bold text-navy">Add a placement</h2><Form students={students ?? []} courses={courses ?? []} /></section>
      <div className="space-y-3">{all.map((p) => (
        <details key={p.id} className="card">
          <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2"><span className="flex items-center gap-3">{p.photo_url ? <img src={p.photo_url} alt="" className="h-9 w-9 rounded-full object-cover ring-1 ring-line" /> : null}<span><b className="text-navy">{p.name}</b> · {p.role ? `${p.role} at ` : ""}{p.company}</span></span>
            <span className="flex gap-2 text-xs"><span className="pill bg-mist text-slate-600">{p.kind}</span>{p.courses?.title ? <span className="pill bg-mist text-slate-600">{p.courses.title}</span> : null}{p.offer_date ? <span className="pill bg-mist text-slate-600">{dayLabel(p.offer_date)}</span> : null}{p.application_id ? <span className="pill bg-mist text-slate-600">from an application</span> : null}<span className={`pill ${p.public ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{p.public ? "On website" : "Private"}</span></span></summary>
          <div className="mt-4"><Form p={p} students={students ?? []} courses={courses ?? []} /></div>
          <form action={deletePlacement} className="mt-2"><input type="hidden" name="id" value={p.id} /><Confirm message={`Remove ${p.name}'s placement?`} className="text-xs text-red-600 underline">Remove</Confirm></form>
        </details>
      ))}{!all.length ? <p className="muted card text-center">No placements recorded yet.</p> : null}</div>
    </>
  );
}
