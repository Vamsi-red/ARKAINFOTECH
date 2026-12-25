import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { Empty, Flash, PageTitle, when } from "@/components/app/ui";
import { openTicket } from "@/app/actions/support";
import { TICKET_STATUS, TICKET_TOPICS } from "@/lib/support";

export const metadata: Metadata = { title: "Support" };

export default async function Support({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; to?: string }> }) {
  const [{ profile }, sp] = await Promise.all([requireStudent("/portal/support"), searchParams]);
  const sb = await createClient();
  const [{ data: tickets }, { data: mine }] = await Promise.all([
    sb.from("tickets").select("id, subject, category, status, updated_at, batch_id").eq("student_id", profile.id).order("updated_at", { ascending: false }),
    sb.from("enrolments").select("batch_id, courses(title)").eq("student_id", profile.id).eq("status", "active").not("batch_id", "is", null),
  ]);
  // their batches that have a trainer (read with the service key: students can't read batch trainers)
  const ids = (mine ?? []).map((e) => e.batch_id!);
  const { data: bs } = ids.length ? await createAdminClient().from("batches").select("id, name, profiles!batches_trainer_id_fkey(full_name)").in("id", ids).not("trainer_id", "is", null) : { data: [] };
  const trainers = (bs ?? []).map((b) => ({ id: b.id, label: `My trainer${b.profiles?.full_name ? ` (${b.profiles.full_name})` : ""} · ${(mine ?? []).find((e) => e.batch_id === b.id)?.courses?.title ?? b.name}` }));
  return (
    <>
      <PageTitle title="Help & support" sub="Ask about classes, fees, certificates or anything else. We reply here and by email." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <form action={openTicket} className="card space-y-4 self-start">
          <h2 className="font-bold text-navy">New request</h2>
          {trainers.length ? <label className="block"><span className="label">Who should answer?</span>
            <select className="input" name="to" defaultValue={trainers.some((x) => x.id === sp.to) ? sp.to : ""}><option value="">The Arka team (fees, certificates, login, anything)</option>
              {trainers.map((x) => <option key={x.id} value={x.id}>{x.label}: questions about the classes and topics</option>)}</select></label> : null}
          <label className="block"><span className="label">What is it about?</span>
            <select className="input" name="category" required defaultValue=""><option value="" disabled>Choose…</option>{Object.entries(TICKET_TOPICS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="block"><span className="label">Subject</span><input className="input" name="subject" required minLength={3} maxLength={150} placeholder="e.g. Can't open the class recording" /></label>
          <label className="block"><span className="label">Details</span><textarea className="input min-h-32" name="body" required maxLength={4000} /></label>
          <button className="btn">Send</button>
        </form>
        <section>
          <h2 className="mb-3 font-bold text-navy">Your requests</h2>
          {tickets?.length ? <ul className="card divide-y divide-line p-0">{tickets.map((t) => { const [label, tone] = TICKET_STATUS[t.status] ?? [t.status, ""]; return (
            <li key={t.id}><a href={`/portal/support/${t.id}`} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-mist">
              <span><b className="text-navy">{t.subject}</b><span className="muted block text-xs">{t.batch_id ? "To your trainer" : TICKET_TOPICS[t.category as keyof typeof TICKET_TOPICS] ?? t.category} · {when(t.updated_at)}</span></span>
              <span className={`pill ${tone}`}>{label}</span></a></li>); })}</ul> : <Empty>No requests yet.</Empty>}
        </section>
      </div>
    </>
  );
}
