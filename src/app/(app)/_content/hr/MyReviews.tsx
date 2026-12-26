import { createClient } from "@/lib/supabase/server";
import { hrReview, managerReview, selfReview, setGoals } from "@/app/actions/talent";
import { niceDay, PLAN_STATUS, RATINGS } from "@/lib/hr";
import type { Database } from "@/lib/database.types";
import { Flash, Status } from "@/components/app/ui";

type Review = Database["public"]["Tables"]["reviews"]["Row"];
const Stars = ({ n }: { n: number | null }) => (n ? <span className="font-semibold text-amber-600">{n}/5 <span className="text-xs font-normal text-slate-500">{RATINGS[n].slice(4)}</span></span> : null);
const RatingSelect = ({ name }: { name: string }) => (
  <select className="input" name={name} required defaultValue=""><option value="" disabled>Choose…</option>{RATINGS.slice(1).map((r, i) => <option key={r} value={i + 1}>{r}</option>)}</select>);

// The goals, the self-assessment and the manager's review, as far as they've got. Used here and on HR → Reviews.
export function ReviewBody({ r, reviewer }: { r: Review; reviewer?: string }) {
  return (
    <div className="space-y-2 text-sm">
      {r.goals ? <div><p className="text-xs font-semibold uppercase text-slate-500">Goals</p><p className="whitespace-pre-line">{r.goals}</p></div> : null}
      {r.self_at ? <div><p className="text-xs font-semibold uppercase text-slate-500">Self-assessment</p><Stars n={r.self_rating} /><p className="whitespace-pre-line text-slate-700">{r.self_note}</p></div> : null}
      {r.manager_at ? <div><p className="text-xs font-semibold uppercase text-slate-500">Review{reviewer ? ` by ${reviewer}` : ""}</p><Stars n={r.manager_rating} /><p className="whitespace-pre-line text-slate-700">{r.manager_note}</p></div> : null}
      {r.hr_at ? <div><p className="text-xs font-semibold uppercase text-slate-500">HR assessment</p><Stars n={r.hr_rating} /><p className="whitespace-pre-line text-slate-700">{r.hr_note}</p></div> : null}
    </div>
  );
}
export function HrForm({ r }: { r: Review }) {
  return (
    <form action={hrReview} className="mt-3 grid gap-2 border-t border-line pt-3">
      <input type="hidden" name="id" value={r.id} />
      <label className="block"><span className="label">HR rating</span><RatingSelect name="hr_rating" /></label>
      <label className="block"><span className="label">HR assessment</span><textarea className="input min-h-20" name="hr_note" required maxLength={2000} placeholder="Attendance, conduct, working with others, anything the manager's review doesn't cover." /></label>
      <div><button className="btn">Add HR assessment</button></div>
    </form>
  );
}
export function ManagerForm({ r, back }: { r: Review; back?: string }) {
  return (
    <form action={managerReview} className="mt-3 grid gap-2 border-t border-line pt-3">
      <input type="hidden" name="id" value={r.id} />{back ? <input type="hidden" name="back" value={back} /> : null}
      <label className="block max-w-xs"><span className="label">Your rating</span><RatingSelect name="manager_rating" /></label>
      <label className="block"><span className="label">Feedback</span><textarea className="input min-h-20" name="manager_note" required maxLength={2000} placeholder="What went well, what to work on, goals for next time." /></label>
      <div><button className="btn">Send the review</button></div>
    </form>
  );
}

// My HR → Reviews and recognition: my reviews (write the self-assessment, read the result), reviews I have to write for my team,
// my improvement plan and recognition from HR.
export default async function MyReviews({ me, here, sp }: { me: string; here: string; sp: { ok?: string; error?: string; s?: string } }) {
  const sb = await createClient();
  const [{ data: mine }, { data: toWrite }, { data: plans }, { data: kudos }, { data: toSet }] = await Promise.all([
    sb.from("reviews").select("*").eq("user_id", me).order("created_at", { ascending: false }).limit(8),
    sb.from("reviews").select("*").eq("reviewer_id", me).eq("status", "manager").order("due_on"),
    sb.from("improvement_plans").select("*").eq("user_id", me).order("starts_on", { ascending: false }).limit(3),
    sb.from("recognitions").select("*").eq("user_id", me).order("created_at", { ascending: false }).limit(6),
    sb.from("reviews").select("*").eq("reviewer_id", me).eq("status", "self").order("due_on"),
  ]);
  const ids = [...new Set([...(mine ?? []).flatMap((r) => [r.reviewer_id, r.manager_by]), ...(toWrite ?? []).map((r) => r.user_id), ...(toSet ?? []).map((r) => r.user_id)].filter((x): x is string => !!x))];
  const { data: people } = ids.length ? await sb.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  const name = (id: string | null) => { const p = people?.find((x) => x.id === id); return p ? p.full_name || p.email || "-" : null; };
  const flash = (s: string) => (sp.s === s ? <div className="mt-3"><Flash ok={sp.ok} error={sp.error} /></div> : null);
  return (
    <>
      {toWrite?.length || sp.s === "to-review" ? <section id="to-review" className="card mt-6 scroll-mt-6">
        <h2 className="font-bold text-navy">Reviews to write ({toWrite?.length ?? 0})</h2>
        <p className="muted text-sm">People who report to you have written their self-assessment. Rate them and give feedback; they&apos;ll read it on their My HR.</p>
        {flash("to-review")}
        {!toWrite?.length ? <p className="muted mt-2 text-sm">All done. Nothing left to review.</p> : null}
        <div className="mt-2 divide-y divide-line">{(toWrite ?? []).map((r) => (
          <div key={r.id} className="py-3"><p className="font-semibold text-navy">{name(r.user_id)} <span className="font-normal text-slate-500">· {r.period} · due {niceDay(r.due_on)}</span></p>
            <ReviewBody r={r} /><ManagerForm r={r} /></div>))}</div>
      </section> : null}

      {toSet?.length ? <section id="goals" className="card mt-6 scroll-mt-6">
        <h2 className="font-bold text-navy">Goals for your team ({toSet.length})</h2>
        <p className="muted text-sm">Reviews HR has started for people who report to you. Set each person&apos;s own goals (targets, KPIs) for the period; they&apos;re told, and you rate them against these at the end.</p>
        {flash("goals")}
        <div className="mt-2 divide-y divide-line">{toSet.map((r) => (
          <form key={r.id} action={setGoals} className="grid gap-2 py-3">
            <input type="hidden" name="id" value={r.id} />
            <p className="font-semibold text-navy">{name(r.user_id)} <span className="font-normal text-slate-500">· {r.period} · self-assessment due {niceDay(r.due_on)}</span></p>
            <textarea className="input min-h-20" name="goals" maxLength={2000} defaultValue={r.goals ?? ""} placeholder="e.g. Close 8 enrolments, reply to every lead within a day, finish the AWS certification." aria-label={`Goals for ${name(r.user_id)}`} />
            <div><button className="btn">{r.goals ? "Save goals" : "Set goals"}</button></div>
          </form>))}</div>
      </section> : null}

      <section id="reviews" className="card mt-6 scroll-mt-6">
        <h2 className="font-bold text-navy">Reviews and recognition</h2>
        {flash("reviews")}
        {kudos?.length ? <ul className="mt-3 flex flex-wrap gap-2">{kudos.map((k) => <li key={k.id} className="rounded-xl bg-amber-50 px-3 py-2 text-sm" title={k.note ?? ""}><b>{k.title}</b>{k.note ? <span className="text-slate-600"> · {k.note}</span> : null}</li>)}</ul> : null}
        {(plans ?? []).filter((p) => p.status === "open" || p.status === "extended").map((p) => (
          <div key={p.id} className="mt-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-sm">
            <p className="font-semibold text-navy">Improvement plan · {niceDay(p.starts_on)} to {niceDay(p.ends_on)} <Status s={PLAN_STATUS[p.status][1]} label={PLAN_STATUS[p.status][0]} /></p>
            <p className="mt-1"><b>Why:</b> {p.reason}</p><p className="whitespace-pre-line"><b>What has to improve:</b> {p.goals}</p>
            <p className="muted mt-1 text-xs">Talk to HR or your manager if you need help with any of it.</p></div>))}
        {mine?.length ? <div className="mt-3 divide-y divide-line">{mine.map((r) => (
          <div key={r.id} className="py-3">
            <p className="font-semibold text-navy">{r.period} <span className="font-normal text-slate-500">· {r.status === "self" ? `self-assessment due ${niceDay(r.due_on)}` : r.status === "manager" ? `waiting for ${name(r.reviewer_id) ?? "HR"}'s review` : "done"}</span></p>
            <ReviewBody r={r} reviewer={name(r.manager_by) ?? undefined} />
            {r.status === "self" ? <form action={selfReview} className="mt-3 grid gap-2">
              <input type="hidden" name="id" value={r.id} />
              <label className="block max-w-xs"><span className="label">Rate yourself</span><RatingSelect name="self_rating" /></label>
              <label className="block"><span className="label">How did it go?</span><textarea className="input min-h-24" name="self_note" required maxLength={2000} placeholder="What you achieved against the goals, what was hard, what you want to learn next." /></label>
              <div><button className="btn">Send my self-assessment</button></div>
            </form> : null}
          </div>))}</div> : !kudos?.length ? <p className="muted mt-2 text-sm">No reviews yet. HR starts them, usually every quarter.</p> : null}
        <p className="muted mt-2 text-xs">{here.startsWith("/sales") ? "Your targets and incentives are under My performance. " : ""}Ratings: 1 needs to improve a lot · 3 meets expectations · 5 outstanding.</p>
      </section>
    </>
  );
}
