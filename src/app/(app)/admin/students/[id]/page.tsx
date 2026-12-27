import { Fragment } from "react";
import { receiptWhatsApp } from "@/lib/templates";
import { siteUrl } from "@/lib/email";
import type { Metadata } from "next";
import { STATES } from "@/lib/invoices";
import Locked from "@/components/app/Locked";
import { openUrl, signedInRecently } from "@/lib/sensitive";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { studentPool } from "@/lib/placement-pool";
import { STANDING } from "@/lib/placements";
import { createClient } from "@/lib/supabase/server";
import { allocateBatch, declineDeletion, enrolStudent, eraseStudent, setAccessUntil, setEnrolmentStatus, updateStudent } from "@/app/actions/admin";
import { Flash, PageTitle, Status, paise, when } from "@/components/app/ui";
import RecordPayment from "./RecordPayment";
import Timeline from "./Timeline";
import Confirm from "@/components/app/Confirm";
import WhatsAppPicker from "@/components/app/WhatsAppPicker";
import { addPlan, deleteInstalment } from "@/app/actions/instalments";
import { messageContext } from "@/lib/messaging";
import { todayIST } from "@/lib/enquiry-query";
import { batchProgress, batchTests } from "@/lib/progress";
import { createAdminClient } from "@/lib/supabase/admin";
import { DOC_KINDS, TICKET_STATUS } from "@/lib/support";
import { verifyDocument } from "@/app/actions/support";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Student" };

export default async function Student({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sb = await createClient();
  const [{ data: s }, { data: enrolments }, { data: payments }, { data: courses }, { data: plan }, msg] = await Promise.all([
    sb.from("profiles").select("*").eq("id", id).maybeSingle(),
    sb.from("enrolments").select("*, courses(title), batches(name)").eq("student_id", id).order("created_at", { ascending: false }),
    sb.from("payments").select("*, courses(title)").eq("student_id", id).order("created_at", { ascending: false }),
    sb.from("courses").select("id, title, fee, batches(id, name, starts_on)").order("sort_order"),
    sb.from("instalments").select("*, courses(title), payments(receipt_no)").eq("student_id", id).order("due_on"),
    messageContext(),
  ]);
  if (!s) notFound();
  const db = createAdminClient();
  const [{ data: docs }, { data: tickets }, [place]] = await Promise.all([
    db.from("student_documents").select("id, kind, file_path, verified_at, created_at").eq("student_id", id).order("created_at", { ascending: false }),
    db.from("tickets").select("id, subject, status, updated_at").eq("student_id", id).order("updated_at", { ascending: false }).limit(10),
    studentPool(id),
  ]);
  const docsLocked = !!docs?.length && !(await signedInRecently()); // files open through /open (checked and recorded)
  const about = ([["Date of birth", s.date_of_birth ? new Date(`${s.date_of_birth}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : null], ["City", s.city], ["State", s.state_code ? STATES[s.state_code] ?? s.state_code : null], ["Address", s.address],
    ["Qualification", [s.qualification, s.specialization].filter(Boolean).join(", ") || null], ["College", s.college], ["Year of passing", s.graduation_year]] as const).filter(([, v]) => v);
  const today = todayIST();
  const progressFor = new Map(await Promise.all((enrolments ?? []).filter((e) => e.batch_id).map(async (e) => [e.id, (await batchProgress(sb, e.batch_id!, [id])).progress.get(id)] as const)));
  const testsFor = new Map(await Promise.all((enrolments ?? []).filter((e) => e.batch_id).map(async (e) => [e.id, (await batchTests(sb, e.batch_id!, [id])).get(id)] as const)));
  const has = new Set((enrolments ?? []).filter((e) => e.status === "active").map((e) => e.course_id));
  const batchIds = (enrolments ?? []).filter((e) => e.status === "active" && e.batch_id).map((e) => e.batch_id!);
  const [{ data: work }, { data: sent }] = batchIds.length ? await Promise.all([
    sb.from("assignments").select("id, title, due_on, batch_id, batches(name, courses(title))").in("batch_id", batchIds).order("due_on", { nullsFirst: false }),
    sb.from("submissions").select("assignment_id, status").eq("student_id", id),
  ]) : [{ data: [] }, { data: [] }];
  return (
    <>
      <PageTitle title={s.full_name || s.email || "Student"} sub={<><a className="underline" href="/admin/students">← All students</a>{s.student_code ? <> · <span className="font-mono">{s.student_code}</span></> : null} · joined {when(s.created_at)} · <a className="underline" href="#timeline">Timeline ↓</a>
        {place ? <> · <a href={`/placement-cell/students/${id}`} title="Placements">Placement: <Status s={STANDING[place.standing][1]} label={STANDING[place.standing][0]} /></a></> : null}</>} />
      <Flash ok={sp.ok} error={sp.error} />
      {s.erased_at ? <p className="mb-6 rounded-lg bg-mist px-4 py-3 text-sm text-slate-700">This student&apos;s data was deleted at their request on {when(s.erased_at)}. Their payments are kept for accounts.</p> : null}
      {s.delete_requested_at && !s.erased_at ? (
        <section id="delete-request" className="card mb-6 scroll-mt-6 border-red-200 bg-red-50/40">
          <h2 className="font-bold text-red-800">Asked to delete their account on {when(s.delete_requested_at)}</h2>
          <p className="mt-1 text-sm text-slate-700">{s.delete_reason ? <>Their reason: &ldquo;{s.delete_reason}&rdquo;</> : "They didn't give a reason."} Check for anything due first (a refund, an unpaid balance). Deleting removes their profile, courses and progress, documents, files, questions, messages and leads, and closes their sign-in. Payments, instalments and cash records stay, under &ldquo;Deleted student&rdquo;.</p>
          <div className="mt-3 flex flex-wrap items-start gap-4">
            <form action={eraseStudent}><input type="hidden" name="id" value={s.id} />
              <Confirm message={`Delete everything about ${s.full_name || "this student"}? This can't be undone.`} className="btn-danger">Delete their data</Confirm></form>
            <form action={declineDeletion} className="flex min-w-72 flex-1 flex-wrap items-end gap-2"><input type="hidden" name="id" value={s.id} />
              <label className="block flex-1"><span className="label">Or decline, with a note to them</span><input className="input" name="note" maxLength={1000} placeholder="For example: there's a refund on its way; we'll delete it once it's paid" /></label>
              <button className="btn-ghost">Decline</button></form>
          </div>
        </section>
      ) : null}
      <div className="grid gap-6 xl:grid-cols-[1fr_1.5fr]">
        <form action={updateStudent} className="card space-y-3">
          <h2 className="font-bold text-navy">Details</h2><input type="hidden" name="id" value={s.id} />
          <label className="block"><span className="label">Email</span><input className="input bg-mist" value={s.email ?? ""} disabled /></label>
          <label className="block"><span className="label">Name</span><input className="input" name="full_name" defaultValue={s.full_name} /></label>
          <label className="block"><span className="label">Phone</span><input className="input" name="phone" defaultValue={s.phone ?? ""} /></label>
          <div className="flex flex-wrap gap-2"><button className="btn">Save</button>
            {s.phone ? <a className="btn-ghost" href={`https://wa.me/${s.phone.replace(/\D/g, "").replace(/^(\d{10})$/, "91$1")}`} target="_blank" rel="noopener">WhatsApp</a> : null}</div>
          {about.length || s.linkedin_url ? <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t border-line pt-3 text-sm">
            {about.map(([k, v]) => <Fragment key={k}><dt className="text-slate-500">{k}</dt><dd>{v}</dd></Fragment>)}
            {s.linkedin_url ? <><dt className="text-slate-500">LinkedIn</dt><dd><a className="text-brand-600 underline" href={s.linkedin_url} target="_blank" rel="noopener">Open profile</a></dd></> : null}</dl>
            : <p className="muted border-t border-line pt-3 text-xs">The student hasn&apos;t added education or other details yet.</p>}
        </form>
        <section className="card">
          <h2 className="mb-3 font-bold text-navy">Enrolments</h2>
          {enrolments?.length ? <ul className="mb-5 divide-y divide-line">{enrolments.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <div><p className="font-medium">{e.courses?.title}{e.batches ? <span className="muted"> · {e.batches.name}</span> : null}</p><p className="muted">{e.source === "manual" ? "Added manually" : "Paid online"} · {when(e.created_at)}</p>
                <form action={setAccessUntil} className="mt-1 flex flex-wrap items-center gap-1 text-xs"><input type="hidden" name="id" value={e.id} /><input type="hidden" name="student_id" value={s.id} />
                  <span className={e.access_until && e.access_until < today ? "font-semibold text-red-600" : "text-slate-600"}>{e.access_until ? (e.access_until < today ? "Access ended" : "Access until") : "Access: lifetime"}</span>
                  <input className="input !h-7 !w-auto !py-0 text-xs" type="date" name="access_until" defaultValue={e.access_until ?? ""} aria-label={`Access end date for ${e.courses?.title}`} />
                  <button className="underline">Save</button><span className="muted">(blank = lifetime)</span></form>
                {progressFor.get(e.id) ? (() => { const p = progressFor.get(e.id)!; return <p className="mt-1 text-xs text-slate-600"><a className="underline" href={`/admin/batches/${e.batch_id}`}>Progress {p.completion}%</a> · attendance {p.attendance === null ? "-" : `${p.attendance}%`} · assignments {p.approved}/{p.total}{(() => { const x = testsFor.get(e.id); return x?.total ? <> · <a className="underline" href={`/admin/batches/${e.batch_id}?tab=tests`}>tests {x.taken ? `avg ${x.avg}%, ${x.passed}/${x.total} passed` : `0/${x.total} taken`}</a></> : null; })()}{p.missedTwo ? <b className="ml-1 text-red-600">· missed last 2 classes</b> : null}</p>; })() : null}</div>
              <div className="flex flex-wrap items-center gap-3">
                {(() => { const bs = (courses ?? []).find((c) => c.id === e.course_id)?.batches ?? []; return bs.length ? (
                  <form action={allocateBatch} className="flex items-center gap-1"><input type="hidden" name="enrolment_id" value={e.id} /><input type="hidden" name="back" value={`/admin/students/${s.id}`} />
                    <select className="input py-1 text-sm" name="batch_id" defaultValue={e.batch_id ?? ""} aria-label={`Batch for ${e.courses?.title}`}><option value="">No batch</option>{bs.map((b) => <option key={b.id} value={b.id}>{b.name} ({dayLabel(b.starts_on)})</option>)}</select>
                    <button className="text-sm underline">{e.batch_id ? "Move" : "Allocate"}</button></form>) : null; })()}
                <Status s={e.status} />
                <form action={setEnrolmentStatus}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="student_id" value={s.id} />
                  <input type="hidden" name="status" value={e.status === "active" ? "revoked" : "active"} />
                  <button className="text-sm underline">{e.status === "active" ? "Remove access" : "Restore access"}</button></form></div>
            </li>))}</ul> : <p className="muted mb-5">No enrolments.</p>}
          <form action={enrolStudent} className="flex flex-wrap gap-2 border-t border-line pt-4">
            <input type="hidden" name="student_id" value={s.id} />
            <select className="input max-w-xs" name="course_id" required aria-label="Course"><option value="">Enrol in a course (e.g. paid on WhatsApp)…</option>
              {(courses ?? []).filter((c) => !has.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
            <select className="input max-w-xs" name="batch_id" aria-label="Batch"><option value="">No batch</option>
              {(courses ?? []).filter((c) => !has.has(c.id) && c.batches.length).map((c) => <optgroup key={c.id} label={c.title}>{c.batches.map((b) => <option key={b.id} value={b.id}>{b.name} ({dayLabel(b.starts_on)})</option>)}</optgroup>)}</select>
            <button className="btn">Enrol</button>
          </form>
        </section>
      </div>
      <section id="instalments" className="card mt-6 scroll-mt-6">
        <h2 className="mb-3 font-bold text-navy">Fee instalments</h2>
        {plan?.length ? <div className="mb-5 overflow-x-auto"><table className="table"><thead><tr><th>Due</th><th>Course</th><th>Amount</th><th>Status</th><th></th></tr></thead>
          <tbody>{plan.map((d) => {
            const late = !d.payment_id && d.due_on < today;
            return (
              <tr key={d.id}><td className="whitespace-nowrap">{dayLabel(d.due_on)}</td><td>{d.courses?.title}{d.note ? <p className="muted text-xs">{d.note}</p> : null}</td><td>{paise(d.amount)}</td>
                <td>{d.payment_id ? <a className="pill bg-emerald-50 text-emerald-700" href={`/receipt/${d.payment_id}`} target="_blank" rel="noopener">Paid{d.payments?.receipt_no ? ` · ARKA-${d.payments.receipt_no}` : ""}</a>
                  : <span className={`pill ${late ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}>{late ? "Overdue" : "Due"}</span>}</td>
                <td className="whitespace-nowrap">{!d.payment_id ? <div className="flex items-center gap-3">
                  {s.phone ? <WhatsAppPicker compact phone={s.phone} templates={msg.templates} preferred="Payment reminder" vars={msg.vars({ name: s.full_name, courseId: d.course_id, dueAmount: d.amount, dueOn: d.due_on })} /> : null}
                  <form action={deleteInstalment}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="student_id" value={s.id} /><Confirm message="Remove this instalment?" className="text-sm text-red-600 underline">Remove</Confirm></form>
                </div> : null}</td></tr>);
          })}</tbody></table></div> : <p className="muted mb-4">No instalments. Add a plan if this student pays in parts.</p>}
        <form action={addPlan} className="grid gap-3 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-5">
          <input type="hidden" name="student_id" value={s.id} />
          <label className="block lg:col-span-2"><span className="label">Course</span><select className="input" name="course_id" required defaultValue=""><option value="" disabled>Choose…</option>{(courses ?? []).map((c) => <option key={c.id} value={c.id}>{c.title} (₹{c.fee.toLocaleString("en-IN")})</option>)}</select></label>
          <label className="block"><span className="label">Amount still to pay (₹)</span><input className="input" name="total" type="number" min={1} step="1" required /></label>
          <label className="block"><span className="label">Split into</span><select className="input" name="parts" defaultValue="2">{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n === 1 ? "1 payment" : `${n} monthly`}</option>)}</select></label>
          <label className="block"><span className="label">First due on</span><input className="input" name="first_due" type="date" required /></label>
          <label className="block sm:col-span-2 lg:col-span-4"><span className="label">Note (optional)</span><input className="input" name="note" maxLength={200} placeholder="e.g. Balance after ₹3,000 advance" /></label>
          <div className="self-end"><button className="btn w-full">Add instalments</button></div>
        </form>
      </section>
      <div className="mt-6"><RecordPayment studentId={s.id} courses={courses ?? []} dues={(plan ?? []).filter((d) => !d.payment_id).map((d) => ({ id: d.id, course_id: d.course_id, amount: d.amount, due_on: d.due_on }))} /></div>
      {work?.length ? <section className="card mt-6 overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">Assignments</h2>
        <table className="table mt-2"><thead><tr><th>Assignment</th><th>Batch</th><th>Due</th><th>Status</th></tr></thead>
          <tbody>{work.map((a) => { const st = sent?.find((x) => x.assignment_id === a.id)?.status; const missing = !st && !!a.due_on && a.due_on < today; return (
            <tr key={a.id}><td><a className="font-medium text-navy underline-offset-4 hover:underline" href={`/admin/batches/${a.batch_id}?tab=assignments`}>{a.title}</a></td>
              <td className="text-sm">{a.batches?.courses?.title} · {a.batches?.name}</td><td className="whitespace-nowrap text-sm">{a.due_on ? dayLabel(a.due_on) : "-"}</td>
              <td><span className={`pill ${st === "approved" ? "bg-emerald-50 text-emerald-700" : st === "changes" ? "bg-amber-50 text-amber-800" : missing ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-600"}`}>
                {st === "approved" ? "Approved" : st === "changes" ? "Sent back" : st === "submitted" ? "Waiting for review" : missing ? "Missing" : "Not sent yet"}</span></td></tr>); })}</tbody></table></section> : null}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section id="documents" className="card scroll-mt-6"><h2 className="mb-2 font-bold text-navy">Documents</h2>
          {docsLocked ? <Locked what="their documents" next={`/admin/students/${s.id}#documents`} /> : null}
          {docs?.length ? <ul className="divide-y divide-line">{docs.map((d) => { return (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span><b className="text-navy">{DOC_KINDS[d.kind as keyof typeof DOC_KINDS] ?? d.kind}</b> <span className="text-slate-500">· {when(d.created_at)}</span></span>
              <span className="flex items-center gap-3">{docsLocked ? null : <a className="font-semibold text-brand-600 underline" href={openUrl("student-files", d.file_path, `/admin/students/${s.id}#documents`)} target="_blank" rel="noopener">View</a>}
                <form action={verifyDocument}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="student_id" value={s.id} />{d.verified_at ? <input type="hidden" name="undo" value="1" /> : null}
                  <button className={d.verified_at ? "pill bg-emerald-50 text-emerald-700" : "btn-ghost px-3 py-1 text-xs"} title={d.verified_at ? "Click to undo" : undefined}>{d.verified_at ? "✓ Verified" : "Mark verified"}</button></form></span></li>); })}</ul>
            : <p className="muted text-sm">No documents uploaded. Students add them from their profile.</p>}
        </section>
        <section className="card"><h2 className="mb-2 font-bold text-navy">Support requests</h2>
          {tickets?.length ? <ul className="divide-y divide-line">{tickets.map((t) => { const [label, tone] = TICKET_STATUS[t.status] ?? [t.status, ""]; return (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><a className="font-semibold text-navy underline" href={`/admin/support/${t.id}`}>{t.subject}</a>
              <span className="flex items-center gap-2 text-slate-500">{when(t.updated_at)} <span className={`pill ${tone}`}>{label}</span></span></li>); })}</ul>
            : <p className="muted text-sm">None.</p>}
        </section>
      </div>
      <section className="card mt-6 overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">Payments</h2>
        <table className="table mt-2"><thead><tr><th>Date</th><th>Course</th><th>Amount</th><th>Status</th><th>How</th><th>Receipt</th></tr></thead>
          <tbody>{(payments ?? []).map((p) => <tr key={p.id}><td>{when(p.paid_at ?? p.created_at)}</td><td>{p.courses?.title}</td><td>{paise(p.amount)}</td><td><Status s={p.status} /></td>
            <td className="text-xs">{p.provider === "manual" ? `${(p.method ?? "").toUpperCase()}${p.reference ? ` · ${p.reference}` : ""}` : <span className="font-mono">{p.razorpay_payment_id ?? p.razorpay_order_id}</span>}</td>
            <td>{p.receipt_no ? <><a className="text-sm text-brand-600 underline" href={`/receipt/${p.id}`} target="_blank" rel="noopener">ARKA-{p.receipt_no}</a>
              {p.status === "paid" && s.phone ? <a className="mt-1 flex w-fit items-center gap-1 text-xs font-semibold text-emerald-700 underline" target="_blank" rel="noopener"
                href={receiptWhatsApp({ phone: s.phone, name: s.full_name, receiptNo: p.receipt_no, amountPaise: p.amount, course: p.courses?.title, site: siteUrl() })}><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2"/></svg> Send on WhatsApp</a> : null}</> : "-"}</td></tr>)}</tbody></table>
        {!payments?.length ? <p className="muted p-5">No payments.</p> : null}</section>
      <Timeline id={s.id} joined={s.created_at} />
    </>
  );
}
