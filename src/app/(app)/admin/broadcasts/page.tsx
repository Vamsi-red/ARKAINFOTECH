import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { segmentPeople, type Segment } from "@/lib/segments";
import { broadcastWhatsApp, sendBroadcast } from "@/app/actions/broadcasts";
import { emailConfigured } from "@/lib/email";
import { Flash, PageTitle, when } from "@/components/app/ui";

export const metadata: Metadata = { title: "Broadcasts" };
const CHANNELS = ["instagram", "google", "facebook", "whatsapp", "linkedin", "youtube", "referral", "referral-code", "direct", "college-visit", "import"];

export default async function Broadcasts({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const s: Segment = { who: (["leads", "students", "dues"].includes(sp.who ?? "") ? sp.who : "leads") as Segment["who"], stage: sp.stage, course: sp.course, batch: sp.batch, channel: sp.channel };
  const sb = await createClient();
  const [people, { data: courses }, { data: batches }, { data: past }] = await Promise.all([
    segmentPeople(s), sb.from("courses").select("id, title").order("sort_order"), sb.from("batches").select("id, name, courses(title)").order("starts_on", { ascending: false }).limit(50),
    sb.from("broadcasts").select("id, subject, recipients, segment, created_at").order("created_at", { ascending: false }).limit(20),
  ]);
  const withEmail = people.filter((p) => p.email).length;
  const hidden = Object.entries(s).filter(([, v]) => v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);
  return (
    <>
      <PageTitle title="Broadcasts" sub="Send one message to a group: a new batch to leads who said “maybe later”, a class update to a batch, a reminder to students with fees due." />
      <Flash ok={sp.ok} error={sp.error} />
      <form className="card mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" method="get">
        <label className="block"><span className="label">Send to</span><select className="input" name="who" defaultValue={s.who}><option value="leads">Leads</option><option value="students">Students</option><option value="dues">Students with fees due (next 7 days)</option></select></label>
        {s.who === "leads" ? <label className="block"><span className="label">Leads</span><select className="input" name="stage" defaultValue={s.stage ?? "open"}><option value="open">Open (new, contacted, interested)</option><option value="later">Said “maybe later” (closed: timing / no response)</option><option value="new">New</option><option value="contacted">Contacted</option><option value="interested">Interested</option><option value="enrolled">Enrolled</option></select></label> : null}
        {s.who !== "dues" ? <label className="block"><span className="label">Course</span><select className="input" name="course" defaultValue={s.course ?? ""}><option value="">Any course</option>{(courses ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label> : null}
        {s.who === "students" ? <label className="block"><span className="label">Batch</span><select className="input" name="batch" defaultValue={s.batch ?? ""}><option value="">Any batch</option>{(batches ?? []).map((b) => <option key={b.id} value={b.id}>{b.courses?.title} · {b.name}</option>)}</select></label> : null}
        {s.who === "leads" ? <label className="block"><span className="label">Source</span><select className="input" name="channel" defaultValue={s.channel ?? ""}><option value="">Any source</option>{CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}</select></label> : null}
        <div className="self-end"><button className="btn-ghost w-full">Update group</button></div>
      </form>
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <form action={sendBroadcast} className="card space-y-3">{hidden}
          <p className="text-sm"><b className="text-navy">{people.length} {people.length === 1 ? "person" : "people"}</b> in this group, <b>{withEmail}</b> with an email address. Unsubscribed people are left out.</p>
          {!emailConfigured() ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Email sending isn&apos;t set up yet, so broadcasts can&apos;t go out. You can still use WhatsApp one by one for leads.</p> : null}
          <label className="block"><span className="label">Subject</span><input className="input" name="subject" maxLength={160} required placeholder="New DevOps weekend batch starts 10 January" /></label>
          <label className="block"><span className="label">Message</span><textarea className="input min-h-48" name="body" maxLength={5000} required placeholder={"We've opened a new weekend batch...\n\nLeave a blank line between paragraphs."} /></label>
          <p className="muted text-xs">Each email starts “Hi {"{first name}"},” and ends with an unsubscribe link. The free email plan sends up to 90 per broadcast.</p>
          <button className="btn" disabled={!withEmail}>Send to {withEmail}</button>
        </form>
        <div className="space-y-6">
          {s.who === "leads" ? <form action={broadcastWhatsApp} className="card text-sm">{hidden}<h2 className="mb-1 font-bold text-navy">WhatsApp instead</h2><p className="muted mb-3">Open these leads in the WhatsApp queue with your templates (up to 200).</p><button className="btn-ghost" disabled={!people.length}>WhatsApp one by one</button></form> : null}
          <section className="card"><h2 className="mb-3 font-bold text-navy">Sent</h2>
            {past?.length ? <ul className="divide-y divide-line text-sm">{past.map((b) => <li key={b.id} className="py-2"><b>{b.subject}</b><p className="muted text-xs">{when(b.created_at)} · {b.recipients} sent · {(b.segment as Segment).who}</p></li>)}</ul> : <p className="muted text-sm">Nothing sent yet.</p>}</section>
        </div>
      </div>
    </>
  );
}
