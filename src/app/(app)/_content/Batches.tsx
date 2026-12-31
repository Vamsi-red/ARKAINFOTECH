import { completionRule } from "@/lib/progress";
import { saveCompletionRule } from "@/app/actions/completion";
import type { Metadata } from "next";
import { requireEditor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { decideBatchRequest, deleteBatch, saveBatch } from "@/app/actions/admin";
import { Flash, PageTitle, Status, day } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import type { Area } from "./area";

export const metadata: Metadata = { title: "Batches" };
const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

// Every batch across all courses in one place. Upcoming ones show on the home page,
// on their course page (with seats left) and in the checkout batch picker.
type BatchRowData = { id: string; course_id: string; name: string; starts_on: string; ends_on: string | null; trainer_id: string | null; schedule: string; seats: number | null; published: boolean };
type Person = { id: string; full_name: string; email: string | null };

function BatchRow({ b, courses, base, trainers }: { b?: BatchRowData; courses: { id: string; title: string }[]; base: Area; trainers: Person[] }) {
  return (
    <form action={saveBatch} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
      <input type="hidden" name="base" value={base} /><input type="hidden" name="return" value="batches" />{b ? <input type="hidden" name="id" value={b.id} /> : null}
      <label className="block"><span className="label">Course</span>
        <select className="input" name="course_id" required defaultValue={b?.course_id ?? ""}><option value="" disabled>Choose…</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      <label className="block"><span className="label">Batch name</span><input className="input" name="name" defaultValue={b?.name} placeholder="January weekend batch" required /></label>
      <label className="block"><span className="label">Starts</span><input className="input" name="starts_on" type="date" defaultValue={b?.starts_on} required /></label>
      <label className="block"><span className="label">Ends (for certificates)</span><input className="input" name="ends_on" type="date" defaultValue={b?.ends_on ?? ""} /></label>
      <label className="block"><span className="label">Schedule</span><input className="input" name="schedule" defaultValue={b?.schedule} placeholder="Sat & Sun, 10am to 1pm IST" /></label>
      <label className="block"><span className="label">Trainer</span><select className="input" name="trainer_id" defaultValue={b?.trainer_id ?? ""}><option value="">Not set</option>{trainers.map((t) => <option key={t.id} value={t.id}>{t.full_name || t.email}</option>)}</select></label>
      <label className="block"><span className="label">Seats</span><input className="input" name="seats" type="number" min={1} defaultValue={b?.seats ?? ""} placeholder="∞" /></label>
      <label className="flex items-center gap-2 pb-2.5 text-sm"><input type="checkbox" name="published" defaultChecked={b?.published ?? true} /> Show</label>
      <button className="btn">{b ? "Save" : "Add batch"}</button>
    </form>
  
  );
}

type Search = { ok?: string; error?: string; show?: string; q?: string; course?: string; trainer?: string };
export async function Batches({ searchParams, base }: { searchParams: Promise<Search>; base: Area }) {
  await requireEditor(base);
  const sp = await searchParams;
  const sb = await createClient();
  const today = todayIST();
  const showPast = sp.show === "past";
  const [{ data: courses }, { data: batches }, { data: enrol }, { data: trainers }, rule] = await Promise.all([
    sb.from("courses").select("id, title").order("sort_order"),
    sb.from("batches").select("*, courses(title)")[showPast ? "lt" : "gte"]("starts_on", today).order("starts_on", { ascending: !showPast }),
    sb.from("enrolments").select("batch_id").eq("status", "active").not("batch_id", "is", null),
    sb.from("profiles").select("id, full_name, email").or("role.eq.trainer,extra_roles.cs.{trainer}").neq("role", "student").order("full_name"),
    base === "/admin" ? completionRule() : Promise.resolve(null),
  ]);
  // students asking to move batch (admins decide)
  const { data: reqs } = base === "/admin" ? await sb.from("batch_requests").select("id, reason, created_at, student_id, profiles!batch_requests_student_id_fkey(full_name, email), from:batches!batch_requests_from_batch_fkey(name), to:batches!batch_requests_to_batch_fkey(id, name, seats, courses(title))").eq("status", "pending").order("created_at") : { data: [] };
  const taken = (id: string) => (enrol ?? []).filter((e) => e.batch_id === id).length;
  const who = new Map((trainers ?? []).map((t) => [t.id, t.full_name || t.email || ""]));
  // ponytail: filtered in memory (15 batches on live); move to the query if batches run into hundreds
  const q = (sp.q ?? "").trim().toLowerCase();
  const all = batches ?? [];
  const shown = all.filter((b) =>
    (!sp.course || b.course_id === sp.course) &&
    (!sp.trainer || (sp.trainer === "none" ? !b.trainer_id : b.trainer_id === sp.trainer)) &&
    (!q || [b.courses?.title, b.name, b.schedule, who.get(b.trainer_id ?? "")].some((t) => t?.toLowerCase().includes(q))));
  const withBatches = (courses ?? []).filter((c) => all.some((b) => b.course_id === c.id));
  const cols = "lg:grid lg:grid-cols-[minmax(0,2fr)_8.5rem_minmax(0,1.3fr)_minmax(0,1fr)_7rem_4.5rem_3rem] lg:gap-3";
  return (
    <>
      <PageTitle title="Batches" sub="Start dates and seat limits for every course. Upcoming batches appear on the home page, the course page and at checkout.">
        <a className="btn-ghost" href={showPast ? `${base}/batches` : `${base}/batches?show=past`}>{showPast ? "Upcoming batches" : "Past batches"}</a>
        {base === "/manager" ? <a className="btn-ghost" href="/manager/calendar">Calendar</a> : null}
      </PageTitle>
      <Flash ok={sp.ok} error={sp.error} />
      {reqs?.length ? (
        <section id="requests" className="card mb-6 scroll-mt-6"><h2 className="font-bold text-navy">Batch change requests ({reqs.length})</h2>
          <p className="muted text-sm">Approving moves the student into the new batch and sends them its welcome, like Allocate on their page. Declining needs a note: they see it.</p>
          <ul className="mt-3 divide-y divide-line">{reqs.map((r) => (
            <li key={r.id} className="py-3 text-sm">
              <p><a className="font-semibold text-navy underline" href={`/admin/students/${r.student_id}`}>{r.profiles?.full_name || r.profiles?.email}</a> · {r.to?.courses?.title} · {r.from?.name ?? "no batch"} → <b>{r.to?.name}</b>
                {r.to?.seats ? <span className={`pill ml-2 ${taken(r.to.id) >= r.to.seats ? "bg-red-50 text-red-700" : "bg-mist text-slate-600"}`}>{taken(r.to.id)} / {r.to.seats} seats</span> : null}<span className="muted"> · {day(r.created_at)}</span></p>
              <p className="mt-1 text-slate-600">{r.reason}</p>
              <form action={decideBatchRequest} className="mt-2 flex flex-wrap items-center gap-2"><input type="hidden" name="id" value={r.id} />
                <input className="input !h-9 min-w-60 flex-1" name="note" maxLength={500} placeholder="Note to the student (needed to decline)" />
                <button className="btn !py-1.5" name="decision" value="approve">Approve</button><button className="btn-ghost !py-1.5" name="decision" value="decline">Decline</button></form>
            </li>))}</ul>
        </section>
      ) : null}
      {!showPast ? (
        <details className="card mb-6" open={!all.length}><summary className="cursor-pointer font-semibold text-brand-600">+ Add a batch</summary>
          <div className="mt-3"><BatchRow courses={courses ?? []} base={base} trainers={trainers ?? []} /></div></details>
      ) : null}
      {all.length > 3 ? (
        <form method="get" className="mb-3 flex flex-wrap gap-2" role="search">
          {showPast ? <input type="hidden" name="show" value="past" /> : null}
          <input className="input !h-10 min-w-56 flex-1" name="q" defaultValue={sp.q} placeholder="Search course, batch, schedule or trainer" aria-label="Search batches" />
          <select className="input !h-10 w-auto" name="course" defaultValue={sp.course ?? ""} aria-label="Course"><option value="">All courses</option>{withBatches.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
          <select className="input !h-10 w-auto" name="trainer" defaultValue={sp.trainer ?? ""} aria-label="Trainer"><option value="">All trainers</option><option value="none">No trainer yet</option>{(trainers ?? []).map((t) => <option key={t.id} value={t.id}>{t.full_name || t.email}</option>)}</select>
          <button className="btn-ghost !h-10">Filter</button>
          {sp.q || sp.course || sp.trainer ? <a className="self-center text-sm text-slate-500 underline" href={showPast ? `${base}/batches?show=past` : `${base}/batches`}>Clear</a> : null}
        </form>
      ) : null}
      <div className="card p-0">
        <div className={`hidden border-b border-line bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-500 ${cols}`}>
          <span>Course and batch ({shown.length}{shown.length < all.length ? ` of ${all.length}` : ""})</span><span>Dates</span><span>Schedule</span><span>Trainer</span><span>Seats</span><span>Status</span><span />
        </div>
        {shown.map((b) => {
          const full = !!b.seats && taken(b.id) >= b.seats;
          return (
            <details key={b.id} id={`b-${b.id}`} className="group border-b border-slate-100 last:border-b-0">
              <summary className={`flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm hover:bg-slate-50 ${cols} lg:items-center`}>
                <span className="min-w-0 basis-full lg:basis-auto">
                  {base === "/admin" ? <a className="block truncate font-semibold text-navy hover:underline" href={`/admin/batches/${b.id}`}>{b.courses?.title}</a> : <b className="block truncate text-navy">{b.courses?.title}</b>}
                  <span className="block truncate text-slate-500">{b.name}</span>
                </span>
                <span className="whitespace-nowrap">{day(b.starts_on)}{b.ends_on ? <span className="block text-xs text-slate-500">to {day(b.ends_on)}</span> : null}</span>
                <span className="min-w-0 truncate text-slate-600">{b.schedule || <span className="text-slate-400">No schedule</span>}</span>
                <span className="min-w-0 truncate">{b.trainer_id ? who.get(b.trainer_id) : <span className="text-amber-700">No trainer</span>}</span>
                <span className={`pill w-fit ${full ? "bg-red-50 text-red-700" : "bg-mist text-slate-600"}`}>{taken(b.id)}{b.seats ? ` / ${b.seats}` : " enrolled"}</span>
                <span><Status s={b.published ? "published" : "draft"} label={b.published ? "shown" : "hidden"} /></span>
                <span className="ml-auto text-sm font-semibold text-brand-600 underline group-open:no-underline lg:ml-0">Edit</span>
              </summary>
              <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-4">
                <BatchRow b={b} courses={courses ?? []} base={base} trainers={trainers ?? []} />
                <form action={deleteBatch} className="mt-2"><input type="hidden" name="base" value={base} /><input type="hidden" name="return" value="batches" />
                  <input type="hidden" name="id" value={b.id} /><input type="hidden" name="course_id" value={b.course_id} />
                  <Confirm message={`Delete “${b.name}”? Enrolled students keep their access.`} className="text-sm text-red-600 underline">Delete</Confirm></form>
              </div>
            </details>
          );
        })}
        {!shown.length ? <p className="muted p-6 text-center">{all.length ? "No batches match. Clear the filters to see all." : showPast ? "No past batches." : "No upcoming batches yet. Add one above."}</p> : null}
      </div>
      {rule ? (
        <form action={saveCompletionRule} className="card mt-6 flex flex-wrap items-end gap-3 text-sm">
          <div className="min-w-60 flex-1"><p className="font-semibold text-navy">Certificate rule</p><p className="muted">A student is eligible with this much attendance and every assignment approved.</p></div>
          <label className="block"><span className="label">Minimum attendance %</span><input className="input !h-10 w-28" type="number" name="min_attendance" min={0} max={100} defaultValue={rule.minAttendance} /></label>
          <label className="flex items-center gap-2 pb-2.5"><input type="checkbox" name="auto" defaultChecked={rule.auto} /> Issue automatically when a batch ends</label>
          <button className="btn">Save rule</button>
        </form>
      ) : null}
    </>
  );
}
