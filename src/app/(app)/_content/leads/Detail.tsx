import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireLeads, type LeadsBase } from "@/lib/auth";
import { LOST_REASONS, lostNote } from "@/lib/lost";
import { createClient } from "@/lib/supabase/server";
import { saveLead } from "@/app/actions/leads";
import { convertLead } from "@/app/actions/payments-admin";
import { deleteEnquiry } from "@/app/actions/admin";
import { Flash, PageTitle, Status, when } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import FollowUp from "./FollowUp";
import WhatsAppPicker from "@/components/app/WhatsAppPicker";
import { messageContext } from "@/lib/messaging";

export const metadata: Metadata = { title: "Lead" };
const STATUSES = ["new", "contacted", "interested", "enrolled", "closed"];

export default async function Lead({ params, searchParams, base }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }>; base: LeadsBase }) {
  const { profile, isAdmin } = await requireLeads(base);
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sb = await createClient();
  const [{ data: e }, { data: admins }] = await Promise.all([
    sb.from("enquiries").select("*, courses(title, slug, fee)").eq("id", id).maybeSingle(),
    isAdmin ? sb.from("profiles").select("id, full_name, email").in("role", ["admin", "manager", "counsellor"]).order("full_name")
      : Promise.resolve({ data: [{ id: profile.id, full_name: profile.full_name, email: profile.email }] }),
  ]);
  if (!e) notFound();
  const { templates, vars } = await messageContext();
  const course = e.courses?.title ?? e.course_label;
  const log = (e.notes ?? "").split("\n").filter(Boolean);
  return (
    <>
      <PageTitle title={e.name} sub={<><a className="underline" href={`${base}/enquiries`}>← All leads</a> · received {when(e.created_at)} · <Status s={e.status} />{e.hot && !["enrolled", "closed"].includes(e.status) ? <span className="pill ml-2 bg-orange-50 text-orange-700">🔥 Hot: opened checkout</span> : null}</>}>
        <a className="btn-ghost" href={`tel:${e.phone}`}>Call {e.phone}</a>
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
            <p><span className="text-slate-500">Channel:</span> <span className="pill bg-mist text-navy">{e.channel ?? "unknown"}</span> · <span className="text-slate-500">form:</span> {e.source === "syllabus" ? "Brochure download" : e.source === "offer" ? "Popup offer" : "Enquiry form"}</p>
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
        </div>
        <div className="space-y-6">
          <section className="card"><h2 className="mb-3 font-bold text-navy">Message on WhatsApp</h2>
            <WhatsAppPicker phone={e.phone} templates={templates} preferred={e.status === "new" ? "First reply" : "Fee details"}
              vars={vars({ name: e.name, courseId: e.course_id, courseLabel: e.course_label })} /></section>
          <form action={saveLead} className="card space-y-4">
            <input type="hidden" name="id" value={e.id} />
            <h2 className="font-bold text-navy">Pipeline</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block"><span className="label">Stage</span><select className="input" name="status" defaultValue={e.status}>{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
              <label className="block"><span className="label">Owner</span><select className="input" name="owner_id" defaultValue={e.owner_id ?? ""}><option value="">Unassigned</option>{(admins ?? []).map((a) => <option key={a.id} value={a.id}>{a.id === profile.id ? "Me" : a.full_name || a.email}</option>)}</select></label>
              <label className="block sm:col-span-2"><span className="label">If closed: why didn&apos;t they join?</span><select className="input" name="lost_reason" defaultValue={e.lost_reason ?? ""}><option value="">Pick a reason (needed when closing)</option>{Object.entries(LOST_REASONS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
              <label className="block sm:col-span-2"><span className="label">If &ldquo;Other&rdquo;: your own reason</span><input className="input" name="lost_note" maxLength={200} defaultValue={e.lost_reason === "other" ? lostNote(e.notes) ?? "" : ""} placeholder="e.g. Moving abroad, wants weekend-only classes" /></label>
            </div>
            <div><span className="label">Next follow-up</span><FollowUp value={e.next_follow_up ?? ""} /></div>
            <label className="block"><span className="label">Add a note (call outcome, objections, next step)</span><textarea className="input min-h-20" name="note" maxLength={2000} placeholder="e.g. Called, interested in weekend batch, asked about EMI. Call back Monday." /></label>
            <button className="btn">Save</button>
          </form>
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
