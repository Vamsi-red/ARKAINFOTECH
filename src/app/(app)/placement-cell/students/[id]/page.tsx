import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePlacement } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { niceDay } from "@/lib/hr";
import { meetingWhen } from "@/lib/work";
import { setStudent } from "@/app/actions/placement-cell";
import { studentPool } from "@/lib/placement-pool";
import { APP_STATUS, lpa, MODES, RESULTS, STANDING, type AppStatus } from "@/lib/placements";
import { Flash, PageTitle, Status, day } from "@/components/app/ui";

export const metadata: Metadata = { title: "Student" };

// One student for the Placements team: details, resume, courses, where they stand (and the override) and every application.
export default async function Student({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requirePlacement();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = createAdminClient(); // student records: read with the service key after the check above
  const [[s], { data: enrols }, { data: docs }, { data: apps }] = await Promise.all([
    studentPool(id),
    db.from("enrolments").select("course_id, status, completed_at, created_at, courses(title)").eq("student_id", id).order("created_at"),
    db.from("student_documents").select("file_path, created_at").eq("student_id", id).eq("kind", "resume").order("created_at", { ascending: false }),
    db.from("placement_applications").select("*, openings(id, title, companies(name)), placement_interviews(*)").eq("student_id", id).order("created_at", { ascending: false }),
  ]);
  if (!s) notFound();
  const signed = docs?.length ? (await db.storage.from("student-files").createSignedUrls(docs.map((d) => d.file_path), 3600)).data ?? [] : [];
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/placement-cell/students" className="text-brand-600 underline">← Students</Link></p>
      <PageTitle title={s.full_name || s.email || "Student"} sub={<>{[s.email, s.phone, s.city].filter(Boolean).join(" · ")} <Status s={STANDING[s.standing][1]} label={STANDING[s.standing][0]} /></>} />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <section className="card text-sm">
          <h2 className="font-bold text-navy">Education and skills</h2>
          <dl className="mt-2 grid grid-cols-[9rem_1fr] gap-y-1">
            <dt className="text-slate-500">Qualification</dt><dd>{[s.qualification, s.specialization].filter(Boolean).join(", ") || "-"}</dd>
            <dt className="text-slate-500">College</dt><dd>{s.college ?? "-"}</dd>
            <dt className="text-slate-500">Year of passing</dt><dd>{s.graduation_year ?? "-"}</dd>
            <dt className="text-slate-500">Skills</dt><dd>{s.skills ?? "-"}</dd>
            <dt className="text-slate-500">LinkedIn</dt><dd>{s.linkedin_url ? <a className="text-brand-600 underline" href={s.linkedin_url} target="_blank" rel="noopener noreferrer">Profile</a> : "-"}</dd>
            <dt className="text-slate-500">Resume</dt><dd>{signed.length ? signed.map((f, i) => f.signedUrl ? <a key={f.path} className="mr-3 text-brand-600 underline" href={f.signedUrl} target="_blank" rel="noopener">{i ? `Older (${day(docs![i].created_at)})` : `Latest (${day(docs![0].created_at)})`}</a> : null) : "Not uploaded yet (students add it under Profile → Documents)"}</dd>
          </dl>
        </section>
        <section className="card text-sm">
          <h2 className="font-bold text-navy">Courses</h2>
          <ul className="mt-2 space-y-1">{(enrols ?? []).map((e) => <li key={e.course_id + e.created_at}>{e.courses?.title} · {e.completed_at ? <span className="text-emerald-700">completed {day(e.completed_at)}</span> : e.status}</li>)}</ul>
          <form action={setStudent} className="mt-4 grid gap-2 border-t border-line pt-3 sm:grid-cols-2">
            <input type="hidden" name="student_id" value={s.id} />
            <label className="block"><span className="label">Placement status</span><select className="input" name="status" defaultValue={s.override ?? ""}>
              <option value="">Automatic (eligible once a course is completed)</option><option value="eligible">Eligible now</option><option value="not_eligible">Not eligible</option><option value="opted_out">Opted out</option></select></label>
            <label className="block"><span className="label">Note</span><input className="input" name="note" maxLength={300} defaultValue={s.note ?? ""} placeholder="Why, for the team" /></label>
            <div><button className="btn">Save</button></div>
          </form>
        </section>
      </div>
      <section className="card mb-6">
        <h2 className="font-bold text-navy">Applications ({apps?.length ?? 0})</h2>
        {apps?.length ? <ul className="mt-2 divide-y divide-line text-sm">{apps.map((a) => (
          <li key={a.id} className="py-3"><p><Link className="font-semibold text-navy hover:underline" href={`/placement-cell/openings/${a.opening_id}#applicants`}>{a.openings?.title} · {a.openings?.companies?.name}</Link> <Status s={APP_STATUS[a.status as AppStatus][1]} label={APP_STATUS[a.status as AppStatus][0]} /></p>
            <p className="muted text-xs">{day(a.created_at)}{a.offer_ctc ? ` · offer ${lpa(a.offer_ctc)}` : ""}{a.joining_date ? ` · joins ${niceDay(a.joining_date)}` : ""}</p>
            {a.placement_interviews.map((i) => <p key={i.id} className="text-xs">{i.round} · {meetingWhen(i.at)} · {MODES[i.mode as keyof typeof MODES]} · {RESULTS[i.result as keyof typeof RESULTS][0]}</p>)}</li>))}</ul>
          : <p className="muted mt-1 text-sm">No applications yet.</p>}
      </section>
    </>
  );
}
