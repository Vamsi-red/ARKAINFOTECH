import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Empty, PageTitle, when } from "@/components/app/ui";
import { TICKET_STATUS, TICKET_TOPICS } from "@/lib/support";

export const metadata: Metadata = { title: "Support" };
const TABS = [["open", "Waiting for us"], ["answered", "Answered"], ["closed", "Closed"]] as const;

export default async function Support({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const status = TABS.some(([k]) => k === sp.status) ? sp.status! : "open";
  const db = createAdminClient();
  const [{ data: tickets }, ...counts] = await Promise.all([
    db.from("tickets").select("id, subject, category, status, updated_at, batch_id, batches(name), profiles!tickets_student_id_fkey(full_name, email)").eq("status", status).order("updated_at", { ascending: status !== "open" ? false : true }).limit(200),
    ...TABS.map(([k]) => db.from("tickets").select("id", { count: "exact", head: true }).eq("status", k)),
  ]);
  return (
    <>
      <PageTitle title="Support" sub="Students' questions from their portal, including the ones sent to a trainer (the trainer answers those). Oldest waiting first." />
      <nav className="mb-4 flex flex-wrap gap-2 text-sm">{TABS.map(([k, v], i) => (
        <a key={k} href={`?status=${k}`} className={`rounded-full px-3 py-1.5 font-semibold ${k === status ? "bg-brand text-white" : "bg-white text-navy ring-1 ring-line"}`}>{v} ({counts[i].count ?? 0})</a>))}</nav>
      {tickets?.length ? <div className="card overflow-x-auto p-0"><table className="table"><thead><tr><th>Subject</th><th>Student</th><th>About</th><th>Last update</th><th>Status</th></tr></thead>
        <tbody>{tickets.map((t) => { const [label, tone] = TICKET_STATUS[t.status] ?? [t.status, ""]; return (
          <tr key={t.id}><td><a className="font-semibold text-navy underline" href={`/admin/support/${t.id}`}>{t.subject}</a></td><td>{t.profiles?.full_name || t.profiles?.email}</td>
            <td>{t.batch_id ? <span className="pill bg-mist text-navy">To the trainer · {t.batches?.name}</span> : TICKET_TOPICS[t.category as keyof typeof TICKET_TOPICS] ?? t.category}</td><td className="whitespace-nowrap">{when(t.updated_at)}</td><td><span className={`pill ${tone}`}>{label}</span></td></tr>); })}</tbody></table></div>
        : <Empty>Nothing here.</Empty>}
    </>
  );
}
