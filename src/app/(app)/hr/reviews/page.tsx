import type { Metadata } from "next";
import Link from "next/link";
import { requireHr } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { addPlan, addRecognition, closePlan, removeRecognition, removeReview, setGoals, startReviews } from "@/app/actions/talent";
import { addDays, niceDay, PLAN_STATUS, STAFF_ROLES } from "@/lib/hr";
import { monthOf, monthRange, periodOf, quarterOf } from "@/lib/periods";
import { Flash, PageTitle, Status, when } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import { HrForm, ManagerForm, ReviewBody } from "@/app/(app)/_content/hr/MyReviews";

export const metadata: Metadata = { title: "Reviews" };
const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? (v.reduce((a, x) => a + x, 0) / v.length).toFixed(1) : "-"; };

// Performance: start reviews for a period, follow them through self-assessment and the manager's review, improvement plans and recognition.
export default async function Reviews({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { user } = await requireHr();
  const sp = await searchParams, today = todayIST();
  const sb = await createClient();
  const [{ data: reviews }, { data: staff }, { data: plans }, { data: kudos }] = await Promise.all([
    sb.from("reviews").select("*").order("created_at", { ascending: false }).limit(300),
    sb.from("profiles").select("id, full_name, email, role, designation").in("role", [...STAFF_ROLES]).eq("is_demo", false).order("full_name"),
    sb.from("improvement_plans").select("*").order("ends_on"),
    sb.from("recognitions").select("*").order("created_at", { ascending: false }).limit(20),
  ]);
  const name = (id: string | null) => { const p = staff?.find((x) => x.id === id); return p ? p.full_name || p.email || "-" : "-"; };
  const team = (staff ?? []).filter((p) => p.role !== "admin");
  const all = reviews ?? [], self = all.filter((r) => r.status === "self"), mgr = all.filter((r) => r.status === "manager"), done = all.filter((r) => r.status === "done");
  const openPlans = (plans ?? []).filter((p) => p.status === "open" || p.status === "extended"), pastPlans = (plans ?? []).filter((p) => !openPlans.includes(p)).slice(-10).reverse();
  const due = (d: string) => <span className={d < today ? "font-semibold text-red-700" : ""}>{d < today ? "overdue · " : "due "}{niceDay(d)}</span>;
  const pick = (n: string) => <label className="block"><span className="label">Person</span><select className="input" name={n} required defaultValue=""><option value="" disabled>Choose…</option>{team.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</select></label>;
  return (
    <>
      <PageTitle title="Reviews" sub="Start a review for a month (monthly targets) or a quarter, with the goals to judge it by; HR or each person's manager can then set their own goals. Each person writes a self-assessment, then their reporting manager rates them (HR does it for people who report to Admin). Everyone reads theirs on My HR." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="card"><p className="text-sm text-slate-500">Self-assessments due</p><p className="text-3xl font-bold text-navy">{self.length}</p><p className="muted text-xs">{self.filter((r) => r.due_on < today).length} overdue</p></div>
        <div className="card"><p className="text-sm text-slate-500">Waiting for a manager</p><p className="text-3xl font-bold text-navy">{mgr.length}</p><p className="muted text-xs">{mgr.filter((r) => !r.reviewer_id).length} for HR to write</p></div>
        <div className="card"><p className="text-sm text-slate-500">Done</p><p className="text-3xl font-bold text-navy">{done.length}</p><p className="muted text-xs">average rating {avg(done.map((r) => r.manager_rating))} / 5</p></div>
      </div>

      {mgr.length ? <section className="card mb-6">
        <h2 className="font-bold text-navy">Waiting for a manager&apos;s review ({mgr.length})</h2>
        <div className="divide-y divide-line">{mgr.map((r) => (
          <details key={r.id} className="py-3" open={!r.reviewer_id && r.user_id !== user.id}>
            <summary className="cursor-pointer text-sm"><b>{name(r.user_id)}</b> · {r.period} · {r.reviewer_id ? `with ${name(r.reviewer_id)}` : "HR writes it"} · {due(r.due_on)}</summary>
            <div className="mt-2"><ReviewBody r={r} />{r.user_id === user.id ? <p className="muted mt-2 text-sm">Your own review: another HR person or an admin writes it.</p> : <ManagerForm r={r} back="/hr/reviews" />}</div>
          </details>))}</div>
      </section> : null}

      {self.length ? <section className="card mb-6 overflow-x-auto">
        <h2 className="font-bold text-navy">Self-assessments due ({self.length})</h2>
        <table className="table mt-2"><thead><tr><th>Name</th><th>Period</th><th>Due</th><th>Reviewer</th><th>Goals</th><th></th></tr></thead><tbody>{self.map((r) => (
          <tr key={r.id}><td className="font-semibold">{name(r.user_id)}</td><td>{r.period}</td><td className="text-sm">{due(r.due_on)}</td><td className="text-sm">{r.reviewer_id ? name(r.reviewer_id) : "HR"}</td>
            <td className="text-sm">{r.user_id === user.id ? <span className="muted">{r.goals ? "Set" : "-"}</span> : <details><summary className="cursor-pointer text-brand-600 underline">{r.goals ? "Change" : "Set goals"}</summary>
              <form action={setGoals} className="mt-2 w-80 max-w-full space-y-2"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value="/hr/reviews" />
                <textarea className="input min-h-20" name="goals" maxLength={2000} defaultValue={r.goals ?? ""} aria-label={`Goals for ${name(r.user_id)}`} /><button className="btn !h-9">Save and tell them</button></form></details>}</td>
            <td><form action={removeReview}><input type="hidden" name="id" value={r.id} /><Confirm message="Remove this review?" className="text-xs text-red-600 underline">Remove</Confirm></form></td></tr>))}</tbody></table>
      </section> : null}

      <form id="start" action={startReviews} className="card mb-6 scroll-mt-6 space-y-3">
        <h2 className="font-bold text-navy">Start reviews</h2>
        <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
          <label className="block"><span className="label">Period</span><input className="input" name="period" required maxLength={60} list="periods" defaultValue={periodOf(quarterOf(monthOf())).label} />
            <datalist id="periods">{[monthRange(monthOf().slice(0, 7)).label, monthRange(addDays(`${monthOf().slice(0, 7)}-28`, 7).slice(0, 7)).label, periodOf(quarterOf(monthOf())).label].map((l) => <option key={l} value={l} />)}</datalist></label>
          <label className="block"><span className="label">Self-assessment due</span><input className="input" type="date" name="due_on" required min={today} defaultValue={addDays(today, 14)} /></label>
        </div>
        <label className="block"><span className="label">Goals and KPIs for everyone (optional; set each person&apos;s own goals after, or let their manager do it)</span><textarea className="input min-h-20" name="goals" maxLength={2000} placeholder="e.g. Hit the monthly target, reply to every lead within a day, finish the AWS course." /></label>
        <fieldset><legend className="label">Who</legend><div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">{team.map((p) => (
          <label key={p.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="user_id" value={p.id} defaultChecked />{p.full_name || p.email}<span className="truncate text-xs text-slate-400">{p.designation}</span></label>))}</div></fieldset>
        <p className="muted text-xs">Everyone ticked gets a bell and an email. Someone who already has a review for this period is skipped.</p>
        <button className="btn">Start reviews</button>
      </form>

      <section id="done" className="card mb-6 scroll-mt-6 overflow-x-auto">
        <h2 className="font-bold text-navy">Done</h2>
        {done.length ? <table className="table mt-2"><thead><tr><th>Name</th><th>Period</th><th>Self</th><th>Manager</th><th>By</th><th>HR</th><th></th></tr></thead><tbody>{done.slice(0, 50).map((r) => (
          <tr key={r.id}><td className="font-semibold"><Link href={`/hr/employees/${r.user_id}#career`} className="hover:underline">{name(r.user_id)}</Link></td><td>{r.period}</td><td>{r.self_rating ?? "-"}/5</td><td className="font-semibold">{r.manager_rating}/5</td>
            <td className="text-sm">{name(r.manager_by)}<p className="muted text-xs">{when(r.manager_at)}</p></td>
            <td className="text-sm">{r.hr_at ? `${r.hr_rating}/5` : "-"}</td>
            <td><details><summary className="cursor-pointer text-sm text-brand-600 underline">{r.hr_at || r.user_id === user.id ? "Read" : "Read · add HR's"}</summary><div className="mt-2 w-80 max-w-full"><ReviewBody r={r} />{r.hr_at || r.user_id === user.id ? null : <HrForm r={r} />}</div></details></td></tr>))}</tbody></table>
          : <p className="muted mt-2 text-sm">None yet.</p>}
      </section>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <section id="plans" className="card scroll-mt-6">
          <h2 className="font-bold text-navy">Improvement plans</h2>
          {openPlans.length ? <ul className="mt-2 divide-y divide-line text-sm">{openPlans.map((p) => (
            <li key={p.id} className="py-3"><p className="font-semibold">{name(p.user_id)} · {niceDay(p.starts_on)} to {niceDay(p.ends_on)} <Status s={PLAN_STATUS[p.status][1]} label={PLAN_STATUS[p.status][0]} /></p>
              <p className="text-slate-600"><b>Why:</b> {p.reason}</p><p className="whitespace-pre-line text-slate-600"><b>Goals:</b> {p.goals}</p>
              <form action={closePlan} className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={p.id} />
                <label className="block"><span className="label">Outcome</span><select className="input !h-9" name="status" defaultValue="passed"><option value="passed">Completed</option><option value="extended">Extend to…</option><option value="closed">Closed</option></select></label>
                <label className="block"><span className="label">New end (if extended)</span><input className="input !h-9" type="date" name="ends_on" min={p.ends_on} /></label>
                <input className="input !h-9 w-48" name="outcome" maxLength={1000} placeholder="Note" aria-label="Outcome note" />
                <button className="btn !h-9">Save</button>
              </form></li>))}</ul> : <p className="muted mt-1 text-sm">No plans in progress.</p>}
          {pastPlans.length ? <details className="mt-2 text-sm"><summary className="cursor-pointer text-brand-600 underline">Earlier plans</summary><ul className="mt-1 space-y-1">{pastPlans.map((p) => (
            <li key={p.id}>{name(p.user_id)} · ended {niceDay(p.ends_on)} · {PLAN_STATUS[p.status][0]}{p.outcome ? ` · “${p.outcome}”` : ""}</li>))}</ul></details> : null}
          <form action={addPlan} className="mt-3 grid gap-2 border-t border-line pt-3 sm:grid-cols-2">
            {pick("user_id")}
            <div className="grid grid-cols-2 gap-2"><label className="block"><span className="label">Starts</span><input className="input" type="date" name="starts_on" required defaultValue={today} /></label>
              <label className="block"><span className="label">Ends</span><input className="input" type="date" name="ends_on" required defaultValue={addDays(today, 60)} /></label></div>
            <label className="block sm:col-span-2"><span className="label">Why</span><textarea className="input min-h-14" name="reason" required maxLength={1000} /></label>
            <label className="block sm:col-span-2"><span className="label">What has to improve, and how you&apos;ll check</span><textarea className="input min-h-16" name="goals" required maxLength={2000} /></label>
            <div><button className="btn">Add plan</button></div>
          </form>
        </section>

        <section id="recognition" className="card scroll-mt-6">
          <h2 className="font-bold text-navy">Recognition</h2>
          <form action={addRecognition} className="mt-2 grid gap-2 sm:grid-cols-2">
            {pick("user_id")}
            <label className="block"><span className="label">Title</span><input className="input" name="title" required maxLength={80} placeholder="Star performer, December" /></label>
            <label className="block sm:col-span-2"><span className="label">Why (optional)</span><input className="input" name="note" maxLength={300} /></label>
            <div><button className="btn">Give recognition</button></div>
          </form>
          {kudos?.length ? <ul className="mt-3 divide-y divide-line text-sm">{kudos.map((k) => (
            <li key={k.id} className="flex items-start justify-between gap-2 py-2"><span><b>{name(k.user_id)}</b> · {k.title}{k.note ? <span className="text-slate-500"> · {k.note}</span> : null}<span className="muted block text-xs">{when(k.created_at)}</span></span>
              <form action={removeRecognition}><input type="hidden" name="id" value={k.id} /><Confirm message="Remove this recognition?" className="text-xs text-red-600 underline">Remove</Confirm></form></li>))}</ul> : null}
        </section>
      </div>
    </>
  );
}
