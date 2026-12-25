import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireHr } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createJoinerAccount, interviewFeedback, removeCandidate, removeInterview, saveCandidate, saveOffer, scheduleInterview, setStage } from "@/app/actions/talent";
import { MODES, RATINGS, RESULTS, SOURCES, STAFF_ROLES, STAGE_TONE, STAGES, type Stage } from "@/lib/hr";
import { inr } from "@/lib/catalog";
import { day, Flash, PageTitle, Status, when } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import Uploader from "@/components/app/Uploader";
import { GIVABLE_ROLES } from "@/lib/team-account";
import { ROLE_LABEL } from "@/lib/org";

export const metadata: Metadata = { title: "Candidate" };

export default async function Candidate({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireHr();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sb = await createClient();
  const [{ data: c }, { data: rounds }, { data: team }, { data: depts }] = await Promise.all([
    sb.from("candidates").select("*").eq("id", id).maybeSingle(),
    sb.from("interviews").select("*").eq("candidate_id", id).order("at"),
    sb.from("profiles").select("id, full_name, email").in("role", [...STAFF_ROLES]).eq("is_demo", false).order("full_name"),
    sb.from("departments").select("id, name").order("sort_order"),
  ]);
  if (!c) notFound();
  const files = [c.resume_path, c.offer_letter_path].filter((x): x is string => !!x);
  const signed = files.length ? (await createAdminClient().storage.from("staff-files").createSignedUrls(files, 3600)).data ?? [] : [];
  const url = (p: string | null) => (p ? signed.find((f) => f.path === p)?.signedUrl ?? undefined : undefined);
  const name = (uid: string | null) => { const p = team?.find((x) => x.id === uid); return p ? p.full_name || p.email || "-" : "-"; };
  const digits = (c.phone ?? "").replace(/\D/g, "");
  return (
    <>
      <Link href="/hr/hiring" className="text-sm text-brand-600 underline">← Hiring</Link>
      <PageTitle title={c.full_name} sub={<>{c.role} · {SOURCES[c.source as keyof typeof SOURCES]} · added {day(c.created_at)}</>}>
        <span className={`pill ${STAGE_TONE[c.stage]}`}>{STAGES[c.stage as Stage]}</span>
      </PageTitle>
      <Flash ok={sp.ok} error={sp.error} />
      <div className="mb-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="card space-y-3 text-sm">
          <div className="flex flex-wrap gap-2">
            {c.phone ? <a className="btn-ghost !h-9" href={`tel:${c.phone}`}>Call {c.phone}</a> : null}
            {digits.length >= 10 ? <a className="btn-ghost !h-9" href={`https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`} target="_blank" rel="noopener">WhatsApp</a> : null}
            {c.email ? <a className="btn-ghost !h-9" href={`mailto:${c.email}`}>Email</a> : null}
            {url(c.resume_path) ? <a className="btn-ghost !h-9" href={url(c.resume_path)} target="_blank" rel="noopener">Resume</a> : null}
          </div>
          {c.note ? <p className="whitespace-pre-line text-slate-700">{c.note}</p> : null}
          <form action={setStage} className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
            <input type="hidden" name="id" value={c.id} />
            <label className="block"><span className="label">Stage</span><select className="input !h-10" name="stage" defaultValue={c.stage}>{Object.entries(STAGES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <button className="btn !h-10">Move</button>
          </form>
        </section>
        <details className="card">
          <summary className="cursor-pointer font-bold text-navy">Edit details</summary>
          <form action={saveCandidate} className="mt-3 grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="id" value={c.id} />
            <label className="block"><span className="label">Name</span><input className="input" name="full_name" required maxLength={80} defaultValue={c.full_name} /></label>
            <label className="block"><span className="label">Applying for</span><input className="input" name="role" required maxLength={80} defaultValue={c.role} /></label>
            <label className="block"><span className="label">Phone</span><input className="input" name="phone" type="tel" maxLength={20} defaultValue={c.phone ?? ""} /></label>
            <label className="block"><span className="label">Email</span><input className="input" name="email" type="email" maxLength={120} defaultValue={c.email ?? ""} /></label>
            <label className="block"><span className="label">Came from</span><select className="input" name="source" defaultValue={c.source}>{Object.entries(SOURCES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <div><Uploader bucket="staff-files" folder="hiring" name="resume_path" accept="application/pdf,image/*,.doc,.docx" label={c.resume_path ? "Replace resume" : "Resume"} /></div>
            <label className="block sm:col-span-2"><span className="label">Notes</span><textarea className="input min-h-16" name="note" maxLength={1000} defaultValue={c.note ?? ""} /></label>
            <div className="sm:col-span-2"><button className="btn">Save</button></div>
          </form>
        </details>
      </div>

      <section id="interviews" className="card mb-6 scroll-mt-6">
        <h2 className="font-bold text-navy">Interviews</h2>
        {rounds?.length ? <ul className="mt-2 divide-y divide-line">{rounds.map((i) => (
          <li key={i.id} className="py-3 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><p className="font-semibold">{i.round} · {when(i.at)} · {MODES[i.mode as keyof typeof MODES]}</p><p className="text-slate-500">with {name(i.interviewer_id)}</p>
                {i.feedback ? <p className="mt-1 text-slate-700">“{i.feedback}”{i.rating ? <span className="text-amber-600"> · {"★".repeat(i.rating)}</span> : null}</p> : null}</div>
              <div className="flex items-center gap-3"><Status s={RESULTS[i.result][1]} label={RESULTS[i.result][0]} />
                <form action={removeInterview}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="candidate_id" value={c.id} /><Confirm message="Remove this interview?" className="text-xs text-red-600 underline">Remove</Confirm></form></div>
            </div>
            {i.result === "pending" ? <details className="mt-2"><summary className="cursor-pointer text-brand-600 underline">Record feedback</summary>
              <form action={interviewFeedback} className="mt-2 grid gap-2 sm:grid-cols-[10rem_14rem_1fr_auto] sm:items-end">
                <input type="hidden" name="id" value={i.id} />
                <label className="block"><span className="label">Result</span><select className="input" name="result" required defaultValue=""><option value="" disabled>Choose…</option><option value="pass">Pass</option><option value="hold">On hold</option><option value="fail">Not a fit</option></select></label>
                <label className="block"><span className="label">Rating</span><select className="input" name="rating" defaultValue="">{RATINGS.map((r, n) => <option key={n} value={n || ""}>{r || "No rating"}</option>)}</select></label>
                <label className="block"><span className="label">Feedback</span><input className="input" name="feedback" required maxLength={1000} /></label>
                <button className="btn">Save</button>
              </form></details> : null}
          </li>))}</ul> : <p className="muted mt-1 text-sm">No interviews yet.</p>}
        <form action={scheduleInterview} className="mt-3 grid gap-2 border-t border-line pt-3 sm:grid-cols-2 lg:grid-cols-[1fr_13rem_9rem_1fr_auto] lg:items-end">
          <input type="hidden" name="candidate_id" value={c.id} />
          <label className="block"><span className="label">Round</span><input className="input" name="round" required maxLength={60} defaultValue={`Round ${(rounds?.length ?? 0) + 1}`} /></label>
          <label className="block"><span className="label">When (IST)</span><input className="input" type="datetime-local" name="at" required /></label>
          <label className="block"><span className="label">How</span><select className="input" name="mode">{Object.entries(MODES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="block"><span className="label">Interviewer</span><select className="input" name="interviewer_id" required defaultValue=""><option value="" disabled>Choose…</option>{team?.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</select></label>
          <button className="btn">Schedule</button>
        </form>
      </section>

      <section id="offer" className="card mb-6 scroll-mt-6">
        <h2 className="font-bold text-navy">Offer and joining</h2>
        {c.offer_ctc != null || c.joining_on || c.offer_letter_path ? <p className="mt-1 text-sm">{c.offer_ctc != null ? <>CTC <b>{inr(Number(c.offer_ctc))}</b> a year</> : null}{c.joining_on ? <> · joins <b>{day(c.joining_on)}</b></> : null}
          {url(c.offer_letter_path) ? <> · <a href={url(c.offer_letter_path)} target="_blank" rel="noopener" className="text-brand-600 underline">Offer letter</a></> : null}</p> : null}
        <form action={saveOffer} className="mt-3 grid gap-3 sm:grid-cols-3 sm:items-end">
          <input type="hidden" name="id" value={c.id} />
          <label className="block"><span className="label">CTC (₹ a year)</span><input className="input" name="offer_ctc" type="number" min={0} step={1000} defaultValue={c.offer_ctc ?? ""} /></label>
          <label className="block"><span className="label">Joining date</span><input className="input" name="joining_on" type="date" defaultValue={c.joining_on ?? ""} /></label>
          <div><Uploader bucket="staff-files" folder="hiring" name="offer_letter_path" accept="application/pdf,image/*" label={c.offer_letter_path ? "Replace offer letter" : "Offer letter"} /></div>
          <div className="sm:col-span-3"><button className="btn">Save offer</button></div>
        </form>
        {c.stage === "joined" ? c.profile_id ? <p className="mt-3 text-sm">Joined. <Link className="font-semibold text-brand-600 underline" href={`/hr/employees/${c.profile_id}`}>Their employee record</Link> (account made; they were emailed how to sign in).</p> : (
          <form action={createJoinerAccount} className="mt-4 rounded-xl bg-mist p-4"><input type="hidden" name="id" value={c.id} />
            <h3 className="font-semibold text-navy">Make their team account</h3>
            <p className="muted text-sm">For {c.email || "their email (add it above first)"}. They get an email saying how to sign in; if they already have a student account, it becomes their team account. Admins are told.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block"><span className="label">Role (what they can open)</span><select className="input" name="role" required defaultValue="">{[<option key="" value="" disabled>Pick one</option>, ...GIVABLE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)]}</select></label>
              <label className="block"><span className="label">Department</span><select className="input" name="department_id" defaultValue=""><option value="">From the role</option>{(depts ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
              <label className="block"><span className="label">Designation</span><input className="input" name="designation" maxLength={80} defaultValue={c.role} /></label>
              <label className="block"><span className="label">Reports to</span><select className="input" name="reports_to" defaultValue=""><option value="">Set later</option>{(team ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</select></label>
            </div>
            <button className="btn mt-3" disabled={!c.email}>Make the account</button>
            <p className="muted mt-2 text-xs">Joining date: {c.joining_on ? day(c.joining_on) : "today (set it above to change)"}.</p>
          </form>) : null}
      </section>
      <form action={removeCandidate}><input type="hidden" name="id" value={c.id} /><Confirm message={`Remove ${c.full_name} and their files? This can't be undone.`} className="text-sm text-red-600 underline">Remove candidate</Confirm></form>
    </>
  );
}
