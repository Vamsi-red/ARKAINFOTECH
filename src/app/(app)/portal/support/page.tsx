import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty, Flash, PageTitle, when } from "@/components/app/ui";
import { openTicket } from "@/app/actions/support";
import { TICKET_STATUS, TICKET_TOPICS } from "@/lib/support";

export const metadata: Metadata = { title: "Support" };

export default async function Support({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ profile }, sp] = await Promise.all([requireStudent("/portal/support"), searchParams]);
  const sb = await createClient();
  const { data: tickets } = await sb.from("tickets").select("id, subject, category, status, updated_at").eq("student_id", profile.id).order("updated_at", { ascending: false });
  return (
    <>
      <PageTitle title="Help & support" sub="Ask about classes, fees, certificates or anything else. We reply here and by email." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <form action={openTicket} className="card space-y-4 self-start">
          <h2 className="font-bold text-navy">New request</h2>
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
              <span><b className="text-navy">{t.subject}</b><span className="muted block text-xs">{TICKET_TOPICS[t.category as keyof typeof TICKET_TOPICS] ?? t.category} · {when(t.updated_at)}</span></span>
              <span className={`pill ${tone}`}>{label}</span></a></li>); })}</ul> : <Empty>No requests yet.</Empty>}
        </section>
      </div>
    </>
  );
}
