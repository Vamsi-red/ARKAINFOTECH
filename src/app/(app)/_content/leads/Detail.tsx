import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { myTree, requireLeads, type LeadsBase } from "@/lib/auth";
import { LOST_REASONS, lostNote } from "@/lib/lost";
import { createClient } from "@/lib/supabase/server";
import { emailLead, saveLead } from "@/app/actions/leads";
import { convertLead } from "@/app/actions/payments-admin";
import { deleteEnquiry } from "@/app/actions/admin";
import { Flash, PageTitle, Status, when } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import FollowUp from "./FollowUp";
import WhatsAppPicker from "@/components/app/WhatsAppPicker";
import { messageContext } from "@/lib/messaging";
import { todayIST } from "@/lib/enquiry-query";
import { createAdminClient } from "@/lib/supabase/admin";
import { siteUrl } from "@/lib/email";
import { createRegLink, cancelRegLink } from "@/app/actions/register";
import { acceptPaidAsFull, decideLink, logCall, meetLead, switchVersion } from "@/app/actions/sales";
import { plainTitle } from "@/lib/branches";
import { isOpen, leadNo, MEETING_KINDS, STAGES, stageLabel } from "@/lib/stages";
import { meetingInput, meetingWhen, PRIORITY } from "@/lib/work";
import { CALL_OUTCOMES, SCORE_TONE, SOURCES, getRules, leadScore } from "@/lib/sales-team";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Lead" };
const ahead = (startsAt: string, minutes: number) => Date.parse(startsAt) + minutes * 60e3 > Date.now(); // not over yet

export default async function Lead({ params, searchParams, base }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }>; base: LeadsBase }) {
  const { profile, isAdmin, isLead } = await requireLeads(base);
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sb = await createClient();
  const [{ data: e }, { data: admins }] = await Promise.all([
    sb.from("enquiries").select("*, courses(title, slug, fee)").eq("id", id).maybeSingle(),
    isLead ? (isAdmin ? sb.from("profiles").select("id, full_name, email").in("role", ["admin", "manager", "counsellor"]) : sb.from("profiles").select("id, full_name, email").in("id", (await myTree(false)) ?? [])).order("full_name")
      : Promise.resolve({ data: [{ id: profile.id, full_name: profile.full_name, email: profile.email }] }),
  ]);
  if (!e) notFound();
  // lead access is already checked by RLS above; links have no policies, so read them with the admin client
  const [{ templates, vars }, { data: regLinks }, { data: allCourses }, { data: calls }, { discount_pct }] = await Promise.all([messageContext(),
    createAdminClient().from("registration_links").select("*").eq("enquiry_id", e.id).order("created_at", { ascending: false }).limit(10),
    sb.from("courses").select("id, title, fee").eq("published", true).order("sort_order"),
    createAdminClient().from("call_logs").select("outcome, note, created_at").eq("enquiry_id", e.id).order("created_at", { ascending: false }).limit(8), getRules()]);
  const [{ data: owners }, { data: meetings }] = await Promise.all([
    createAdminClient().from("change_log").select("at, actor_name, diff").eq("table_name", "enquiries").eq("row_id", e.id).contains("changed", ["owner_id"]).order("id").limit(50),
    createAdminClient().from("meetings").select("id, title, starts_at, minutes, place, agenda, notes, created_by").eq("enquiry_id", e.id).order("starts_at", { ascending: false }).limit(20)]);
  // owner ids in the history → names (older entries only say the owner changed)
  const ownerIds = [...new Set([e.owner_id, ...(meetings ?? []).map((m) => m.created_by), ...(owners ?? []).flatMap((o) => ((o.diff as Record<string, [string | null, string | null]> | null)?.owner_id ?? []))].filter((x): x is string => !!x))];
  const { data: ppl } = ownerIds.length ? await createAdminClient().from("profiles").select("id, full_name, email").in("id", ownerIds) : { data: [] };
  const nameOf = (id: string | null | undefined) => (id ? (ppl ?? []).find((p) => p.id === id)?.full_name || (ppl ?? []).find((p) => p.id === id)?.email || "someone" : "nobody");
  const moves = (owners ?? []).map((o) => ({ at: o.at, by: o.actor_name, pair: (o.diff as Record<string, [string | null, string | null]> | null)?.owner_id }));
  const score = leadScore(e);
  const rupee = (p: number) => "₹" + (p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const { data: linkPays } = regLinks?.length ? await createAdminClient().from("payments").select("link_code, amount, gst_amount").in("link_code", regLinks.map((l) => l.code)).eq("status", "paid") : { data: [] };
  const paidOn = (code: string) => (linkPays ?? []).filter((p) => p.link_code === code).reduce((a, p) => a + p.amount - p.gst_amount, 0);
  const titleOf = (id: string) => allCourses?.find((c) => c.id === id)?.title ?? "Course";
  const course = e.courses?.title ?? e.course_label;
  // the student's courses that have another version (Self-Paced / Mentor-Led) to move them to
  const canMove = isLead || e.owner_id === profile.id;
  const { data: enrs } = e.student_id && canMove ? await createAdminClient().from("enrolments").select("id, course_id, courses(title)").eq("student_id", e.student_id).eq("status", "active") : { data: [] };
  const versions = (enrs ?? []).map((x) => ({ id: x.id, title: x.courses?.title ?? "Course",
    others: (allCourses ?? []).filter((c) => !enrs?.some((y) => y.course_id === c.id) && plainTitle(c.title) === plainTitle(x.courses?.title ?? "")) })).filter((v) => v.others.length);
  const log = (e.notes ?? "").split("\n").filter(Boolean);
  return (
    <>
      <PageTitle title={e.name} sub={<><a className="underline" href={`${base}/enquiries`}>← All leads</a> · {leadNo(e.lead_no)} · received {when(e.created_at)} · <Status s={e.status} label={stageLabel(e.status, e.owner_id)} />{e.priority === "high" && isOpen(e.status) ? <span className="pill ml-2 bg-red-50 text-red-700">High priority</span> : null}{e.hot && !["enrolled", "closed"].includes(e.status) ? <span className="pill ml-2 bg-orange-50 text-orange-700">Hot: opened checkout</span> : null}{!e.hot && !["enrolled", "closed"].includes(e.status) ? <span className={`pill ml-2 ${SCORE_TONE[score.label]}`} title={`Lead score ${score.points}`}>{score.label}</span> : null}</>}>
        <a className="btn-ghost" href={`tel:${e.phone}`}>Call {e.phone}</a>
        {base === "/sales" ? <a className="btn" href={`/sales/next?skip=${e.id}`}>Next lead →</a> : null}
      </PageTitle>
      <Flash ok={sp.ok} error={sp.error} />
      <div className="grid gap-6 xl:grid-cols-[1fr_1.2fr]">
        <div className="space-y-6">
          <section className="card space-y-2 text-sm">
            <h2 className="mb-2 font-bold text-navy">Contact</h2>
            <p><span className="text-slate-500">Phone:</span> {e.phone}</p>
            <p><span className="text-slate-500">Email:</span> {e.email ? <a className="underline" href={`mailto:${e.email}`}>{e.email}</a> : "-"}</p>
            {e.college ? <p><span className="text-slate-500">College:</span> {e.college}</p> : null}
            <p><span className="text-slate-500">Course:</span> {course ?? "General enquiry"}</p>
            {e.message ? <p className="whitespace-pre-line rounded-lg bg-mist p-3 text-slate-700">{e.message}</p> : null}
          </section>
          <section className="card space-y-1.5 text-sm">
            <h2 className="mb-2 font-bold text-navy">Where they came from</h2>
            <p><span className="text-slate-500">Channel:</span> <span className="pill bg-mist text-navy">{e.channel ?? "unknown"}</span> · <span className="text-slate-500">form:</span> {e.source === "syllabus" ? "Brochure download" : e.source === "offer" ? "Popup offer" : e.source === "register" ? "Enrol form" : e.source === "checkout" ? "Opened checkout" : SOURCES[e.source] ?? "Enquiry form"}</p>
            {e.utm_source || e.utm_medium || e.utm_campaign ? <p><span className="text-slate-500">Campaign:</span> {[e.utm_source, e.utm_medium, e.utm_campaign].filter(Boolean).join(" / ")}</p> : null}
            {e.referrer ? <p><span className="text-slate-500">Referring site:</span> {e.referrer}</p> : null}
            {e.landing_page ? <p className="break-all"><span className="text-slate-500">First page:</span> {e.landing_page}</p> : null}
          </section>
          {isAdmin ? <section className="card text-sm">
            <h2 className="mb-2 font-bold text-navy">Student account</h2>
            {e.student_id ? (
              <p>Converted. <a className="font-semibold text-brand-600 underline" href={`/admin/students/${e.student_id}`}>Open student → record payment or enrol</a></p>
            ) : e.email ? (
              <form action={convertLead}><input type="hidden" name="id" value={e.id} />
                <p className="muted mb-3">Paid on WhatsApp or ready to join? Create their student account (they sign in with Google or “Forgot password” using {e.email}).</p>
                <button className="btn">Create student account</button></form>
            ) : <p className="muted">Add an email for this lead to create a student account (ask them on WhatsApp).</p>}
          </section> : null}
          {versions.length ? <section className="card space-y-3 text-sm" id="versions">
            <h2 className="font-bold text-navy">Course version</h2>
            <p className="muted">The registration page shows each course once and enrols in its Self-Paced version where there is one. Move the student to the version they agreed; their payment moves with them.</p>
            {versions.map((v) => (
              <form key={v.id} action={switchVersion} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="enquiry_id" value={e.id} /><input type="hidden" name="enrolment_id" value={v.id} />
                <span className="font-semibold text-navy">{v.title}</span><span className="text-slate-400">to</span>
                <select className="input !h-9 !w-auto" name="course_id" aria-label={`Move ${v.title} to`}>{v.others.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</select>
                <Confirm message={`Move ${e.name} from ${v.title} to the version you picked? They lose access to ${v.title}.`} className="btn-ghost !h-9">Move</Confirm>
              </form>))}
          </section> : null}
        </div>
        <div className="space-y-6">
          <section className="card space-y-3" id="calls"><h2 className="font-bold text-navy">Log a call</h2>
            <form action={logCall} className="space-y-3"><input type="hidden" name="id" value={e.id} />
              <input className="input" name="note" maxLength={500} placeholder="Note (optional): what did they say?" />
              <label className="flex flex-wrap items-center gap-2 text-sm"><span className="text-slate-500">Call back on</span><input className="input !h-9 !w-auto" type="date" name="callback" min={todayIST()} /><span className="text-xs text-slate-400">(only for “Call back later”)</span></label>
              <div className="flex flex-wrap gap-2">{Object.entries(CALL_OUTCOMES).map(([k, t]) => (
                <button key={k} name="outcome" value={k} className={`rounded-lg px-3 py-2 text-sm font-semibold ring-1 ${k === "connected" ? "bg-emerald-600 text-white ring-emerald-600" : k === "wrong_number" ? "text-red-700 ring-red-200" : "text-navy ring-line hover:bg-mist"}`}>{t}</button>))}</div>
              {base === "/sales" ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="next" value="1" defaultChecked /> Open my next lead after logging</label> : null}
            </form>
            {calls?.length ? <ul className="space-y-1 text-sm">{calls.map((c, i) => <li key={i} className="flex justify-between gap-3"><span><b>{CALL_OUTCOMES[c.outcome] ?? c.outcome}</b>{c.note ? ` · ${c.note}` : ""}</span><span className="shrink-0 text-xs text-slate-400">{when(c.created_at)}</span></li>)}</ul> : <p className="muted text-sm">No calls logged yet.</p>}
          </section>
          <section id="message" className="card scroll-mt-6"><h2 className="mb-3 font-bold text-navy">Send a message</h2>
            <WhatsAppPicker phone={e.phone} templates={templates} preferred={e.status === "new" ? "First reply" : "Fee details"}
              vars={vars({ name: e.name, courseId: e.course_id, courseLabel: e.course_label })} email={e.email ? { to: e.email, action: emailLead, fields: { id: e.id } } : undefined} />
            <p className="muted mt-2 text-xs">WhatsApp and SMS open on your phone with the message filled in. {e.email ? "Email goes from Arka's address; replies come to you." : "There's no email address for them, so email isn't available."}</p></section>
          <section className="card space-y-4" id="reg-links">
            <h2 className="font-bold text-navy">Registration link (fee locked)</h2>
            <p className="muted">Fix the course and the total fee you agreed, then send the link. They pay online, the full fee or any amount at a time (GST 18% added on each payment), until it&apos;s cleared. Course access opens once the full fee is paid.</p>
            <form action={createRegLink} className="space-y-3">
              <input type="hidden" name="enquiry_id" value={e.id} />
              <fieldset><legend className="label">Courses</legend>
                <div className="grid max-h-56 gap-1.5 overflow-auto rounded-lg p-2 ring-1 ring-line sm:grid-cols-2">{(allCourses ?? []).map((c) => (
                  <label key={c.id} className="flex items-start gap-2 text-sm"><input type="checkbox" name="course_ids" value={c.id} defaultChecked={c.id === e.course_id} className="mt-1" />
                    <span>{c.title} <span className="text-slate-400">· {rupee(c.fee * 100)}</span></span></label>))}</div></fieldset>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block"><span className="label">Total agreed fee (₹, before GST)</span><input className="input" name="fee" type="number" min={1} step="1" required placeholder="e.g. 15000" defaultValue={e.courses?.fee || undefined} />
                  {discount_pct ? <span className="muted mt-1 block text-xs">Up to {discount_pct}% below the listed fee{e.courses?.fee ? ` (lowest ${rupee(Math.ceil(e.courses.fee * (100 - discount_pct)))} for ${plainTitle(e.courses.title)})` : ""}. Lower needs a team lead or admin to approve. Once sent, the fee can&apos;t be changed.</span> : null}</label>
                <label className="block"><span className="label">Minimum per payment (₹, optional)</span><input className="input" name="min" type="number" min={1} step="1" placeholder="blank = ₹1,000 first, then any" /></label>
                <label className="block"><span className="label">Balance due by (optional)</span><input className="input" name="due_on" type="date" /></label>
                <label className="block"><span className="label">Link valid for (until the first payment)</span><select className="input" name="days" defaultValue="7">{[1, 3, 7, 14, 30].map((d) => <option key={d} value={d}>{d} day{d === 1 ? "" : "s"}</option>)}</select></label>
              </div>
              <button className="btn">Create registration link</button>
            </form>
            {regLinks?.length ? <ul className="space-y-2 text-sm">{regLinks.map((l) => {
              const url = `${siteUrl()}/enrol/${l.code}`;
              const paid = paidOn(l.code);
              const state = l.payment_id || paid >= l.fee ? "Paid" : l.cancelled ? "Cancelled" : l.approval === "needed" ? "Needs approval" : l.approval === "rejected" ? "Discount rejected" : paid ? "Part paid" : new Date(l.expires_at) < new Date() ? "Expired" : "Open";
              const wa = `https://wa.me/${e.phone.replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91")}?text=${encodeURIComponent(`Hi ${e.name}, here is your Arka Infotech registration link for ${l.course_ids.map(titleOf).join(", ")}. ${paid ? `Paid so far ${rupee(paid)}, balance ${rupee(l.fee - paid)}` : `Fee ${rupee(l.fee)} + GST`}. Pay the full amount or in parts here: ${url}`)}`;
              return <li key={l.code} className="rounded-lg bg-mist px-3 py-2">
                <p className="flex flex-wrap items-center justify-between gap-2"><b>{l.course_ids.map(titleOf).join(", ")}</b>
                  <span className={`pill ${state === "Paid" ? "bg-emerald-50 text-emerald-700" : state === "Open" ? "bg-blue-50 text-blue-700" : state === "Part paid" || state === "Needs approval" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-500"}`}>{state}</span></p>
                {state === "Needs approval" ? <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">{isLead ? <>
                  <form action={decideLink}><input type="hidden" name="code" value={l.code} /><input type="hidden" name="enquiry_id" value={e.id} /><button name="decision" value="approve" className="font-semibold text-emerald-700 underline">Approve discount</button></form>
                  <form action={decideLink}><input type="hidden" name="code" value={l.code} /><input type="hidden" name="enquiry_id" value={e.id} /><button name="decision" value="reject" className="text-red-600 underline">Reject</button></form>
                </> : <span className="text-amber-800">Waiting for a team lead or admin to approve this fee.</span>}</div> : null}
                <p className="text-slate-600">Fee {rupee(l.fee)} + GST{l.min_amount ? ` · min ${rupee(l.min_amount)} a payment` : " · any amount"}{l.due_on ? ` · balance due ${dayLabel(l.due_on)}` : ""}{paid ? "" : ` · valid until ${when(l.expires_at)}`}</p>
                {paid ? <p className="text-slate-600">Paid <b>{rupee(paid)}</b> of {rupee(l.fee)}{paid < l.fee ? <> · balance <b className="text-amber-800">{rupee(l.fee - paid)}</b></> : null}</p> : null}
                {state === "Open" || state === "Part paid" ? <>
                  <p className="mt-1 select-all break-all font-mono text-xs text-slate-700">{url}</p>
                  <div className="mt-2 flex flex-wrap gap-3"><a className="font-semibold text-emerald-700 underline" href={wa} target="_blank" rel="noopener">Send on WhatsApp</a>
                    <form action={cancelRegLink}><input type="hidden" name="code" value={l.code} /><input type="hidden" name="enquiry_id" value={e.id} /><button className="text-red-600 underline">Cancel link</button></form>
                    {state === "Part paid" && (isLead || e.owner_id === profile.id) ? <form action={acceptPaidAsFull}><input type="hidden" name="code" value={l.code} /><input type="hidden" name="enquiry_id" value={e.id} />
                      <Confirm message={`Accept ${rupee(paid)} as the full fee and unlock the course now? (Only if you agreed this lower fee.)`} className="font-semibold text-brand-600 underline">Accept {rupee(paid)} as full fee</Confirm></form> : null}</div>
                </> : null}
              </li>;
            })}</ul> : null}
          </section>
          <form action={saveLead} className="card space-y-4">
            <input type="hidden" name="id" value={e.id} />
            <h2 className="font-bold text-navy">Pipeline</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block"><span className="label">Stage</span><select className="input" name="status" defaultValue={e.status}>{STAGES.map((s) => <option key={s} value={s}>{s === "new" ? "New / Assigned" : stageLabel(s)}</option>)}</select></label>
              <label className="block"><span className="label">Owner</span><select className="input" name="owner_id" defaultValue={e.owner_id ?? ""}><option value="">Unassigned</option>{(admins ?? []).map((a) => <option key={a.id} value={a.id}>{a.id === profile.id ? "Me" : a.full_name || a.email}</option>)}</select></label>
              <label className="block"><span className="label">Priority</span><select className="input" name="priority" defaultValue={e.priority}>{Object.entries(PRIORITY).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select></label>
              <label className="block"><span className="label">Expected fee (₹, before GST)</span><input className="input" name="expected" type="number" min={0} step="1" defaultValue={e.expected_amount === null ? "" : e.expected_amount / 100} placeholder={e.courses?.fee ? `Course fee: ${e.courses.fee}` : "e.g. 15000"} /></label>
              <label className="block sm:col-span-2"><span className="label">If lost: why didn&apos;t they join?</span><select className="input" name="lost_reason" defaultValue={e.lost_reason ?? ""}><option value="">Pick a reason (needed for Lost)</option>{Object.entries(LOST_REASONS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
              <label className="block sm:col-span-2"><span className="label">If &ldquo;Other&rdquo;: your own reason</span><input className="input" name="lost_note" maxLength={200} defaultValue={e.lost_reason === "other" ? lostNote(e.notes) ?? "" : ""} placeholder="e.g. Moving abroad, wants weekend-only classes" /></label>
            </div>
            <div><span className="label">Next follow-up</span><FollowUp value={e.next_follow_up ?? ""} /></div>
            <label className="block"><span className="label">Add a note (call outcome, objections, next step)</span><textarea className="input min-h-20" name="note" maxLength={2000} placeholder="e.g. Called, interested in weekend batch, asked about EMI. Call back Monday." /></label>
            <button className="btn">Save</button>
          </form>
          <section className="card space-y-4" id="meetings"><h2 className="font-bold text-navy">Meetings</h2>
            {meetings?.length ? <ul className="space-y-2 text-sm">{meetings.map((m) => {
              const upcoming = ahead(m.starts_at, m.minutes);
              return <li key={m.id} className="rounded-lg bg-mist px-3 py-2">
                <p className="flex flex-wrap justify-between gap-2"><b>{m.title.replace(` with ${e.name}`, "")}</b><span className={upcoming ? "font-semibold text-blue-700" : "text-slate-500"}>{meetingWhen(m.starts_at)} · {m.minutes} min</span></p>
                <p className="text-slate-600">{nameOf(m.created_by)}{m.place ? <> · {/^https?:\/\//.test(m.place) ? <a className="underline" href={m.place} target="_blank" rel="noopener noreferrer">Join link</a> : m.place}</> : null}</p>
                {m.agenda ? <p className="text-slate-600">{m.agenda}</p> : null}
                {m.notes ? <p className="mt-1 whitespace-pre-line">{m.notes}</p> : m.created_by === profile.id ? <a className="text-brand-600 underline" href={`${base}/work?tab=meetings#meeting-${m.id}`}>{upcoming ? "Open in My Work" : "Write what happened"}</a> : null}
              </li>; })}</ul> : <p className="muted text-sm">No meetings yet.</p>}
            <form action={meetLead} className="space-y-3 border-t border-line pt-3"><input type="hidden" name="id" value={e.id} />
              <div className="grid gap-3 sm:grid-cols-[1fr_1.3fr_7rem]">
                <label className="block"><span className="label">Kind</span><select className="input" name="kind" defaultValue="counselling">{Object.entries(MEETING_KINDS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
                <label className="block"><span className="label">When</span><input className="input" type="datetime-local" name="starts_at" required min={meetingInput(new Date().toISOString()).slice(0, 10) + "T00:00"} /></label>
                <label className="block"><span className="label">Length</span><select className="input" name="minutes" defaultValue="30">{[15, 30, 45, 60, 90, 120].map((n) => <option key={n} value={n}>{n < 60 ? `${n} min` : `${n / 60} h`.replace(".5", "½")}</option>)}</select></label>
              </div>
              <label className="block"><span className="label">Where (office, or a video link)</span><input className="input" name="place" maxLength={500} placeholder="e.g. Arka office, Ameerpet or https://meet.google.com/…" /></label>
              <label className="block"><span className="label">Agenda (optional)</span><input className="input" name="agenda" maxLength={2000} placeholder="e.g. Walk through the DevOps syllabus and EMI options" /></label>
              <button className="btn-ghost">Set up meeting</button>
              <p className="muted text-xs">It shows in your My Work meetings with a reminder that morning, and becomes the next follow-up.{["new", "contacted", "interested"].includes(e.status) ? " The lead moves to Counselling." : ""}</p>
            </form>
          </section>
          <section className="card text-sm"><h2 className="mb-2 font-bold text-navy">Owner history</h2>
            <p>{e.owner_id ? <>Owned by <b>{nameOf(e.owner_id)}</b>{moves.length ? "" : " since it came in"}.</> : moves.length ? "No owner right now." : "No owner yet."}</p>
            {moves.length ? <ol className="mt-2 space-y-1">{moves.map((m, i) => <li key={i} className="flex flex-wrap justify-between gap-x-3"><span>{m.pair ? <>{nameOf(m.pair[0])} → <b>{nameOf(m.pair[1])}</b></> : "Owner changed"}{m.by ? <span className="text-slate-500"> · by {m.by}</span> : null}</span><span className="text-xs text-slate-400">{when(m.at)}</span></li>)}</ol> : null}
          </section>
          <section className="card">
            <h2 className="mb-3 font-bold text-navy">Activity</h2>
            {log.length ? <ol className="space-y-2 text-sm">{log.map((l, i) => {
              const m = l.match(/^\[(.+?)\]\s*(.*)$/);
              return <li key={i} className="rounded-lg bg-mist px-3 py-2">{m ? <><span className="text-xs text-slate-500">{m[1]}</span><p>{m[2]}</p></> : l}</li>;
            })}</ol> : <p className="muted">No activity yet.</p>}
          </section>
          {isAdmin ? <form action={deleteEnquiry}><input type="hidden" name="id" value={e.id} /><Confirm message={`Delete ${e.name}'s lead permanently?`} className="text-sm text-red-600 underline">Delete lead</Confirm></form> : null}
        </div>
      </div>
    </>
  );
}
