import type { Metadata } from "next";
import Link from "next/link";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { myCourses } from "@/lib/learning";
import { TICKET_STATUS } from "@/lib/support";
import { PageTitle, when } from "@/components/app/ui";

export const metadata: Metadata = { title: "Messages" };
const daysAgo = (n: number) => new Date(Date.now() - n * 864e5).toISOString();

// Inbox: replies on my help requests, and the chat from my recent classes (last 30 days). Replying happens where each lives.
export default async function Messages() {
  const { profile } = await requireStudent("/portal/messages");
  const sb = await createClient(), mine = await myCourses(sb, profile.id);
  const batches = mine.flatMap((c) => (c.batch ? [c.batch] : []));
  const [{ data: tickets }, { data: sessions }] = await Promise.all([
    sb.from("tickets").select("id, subject, status, updated_at").eq("student_id", profile.id).order("updated_at", { ascending: false }).limit(20),
    batches.length ? sb.from("class_sessions").select("id, batch_id, title, starts_at").in("batch_id", batches).gte("starts_at", daysAgo(30)).lte("starts_at", daysAgo(0)) : Promise.resolve({ data: [] }),
  ]);
  const [{ data: replies }, { data: chat }] = await Promise.all([
    tickets?.length ? sb.from("ticket_messages").select("ticket_id, author_id, body, created_at").in("ticket_id", tickets.map((t) => t.id)).order("created_at", { ascending: false }) : Promise.resolve({ data: null }),
    sessions?.length ? sb.from("class_messages").select("session_id, author_id, body, created_at").in("session_id", sessions.map((s) => s.id)).order("created_at", { ascending: false }).limit(300) : Promise.resolve({ data: null }),
  ]);
  // the newest message per conversation (rows come newest first), with how many there are
  const lastOf = <T extends { created_at: string; author_id: string | null }>(rows: T[] | null, key: (r: T) => string) => { const m = new Map<string, T & { n: number }>(); for (const r of rows ?? []) { const k = key(r), had = m.get(k); if (had) had.n++; else m.set(k, { ...r, n: 1 }); } return m; };
  const lastReply = lastOf(replies, (r) => r.ticket_id), lastChat = lastOf(chat, (r) => r.session_id);
  // names of the people who wrote last (students can't read each other's profiles)
  const ids = [...new Set([...lastReply.values(), ...lastChat.values()].flatMap((r) => (r.author_id ? [r.author_id] : [])))];
  const { data: people } = ids.length ? await createAdminClient().from("profiles").select("id, full_name, role").in("id", ids) : { data: [] };
  const name = (id: string | null) => { if (id === profile.id) return "You"; const p = people?.find((x) => x.id === id); return p?.full_name || (p?.role === "student" ? "A student" : "Arka team"); };
  const chats = [...lastChat.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    <>
      <PageTitle title="Messages" sub="Replies from the Arka team on your help requests, and the chat from your recent classes." />
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card"><div className="mb-2 flex items-center justify-between gap-2"><h2 className="font-bold text-navy">Help &amp; support</h2><Link className="text-sm font-semibold text-brand-600 underline" href="/portal/support">New request</Link></div>
          {tickets?.length ? <ul className="divide-y divide-line text-sm">{tickets.map((t) => {
            const r = lastReply.get(t.id), [label, tone] = TICKET_STATUS[t.status] ?? [t.status, ""], waiting = r && r.author_id !== profile.id;
            return (
              <li key={t.id} className="py-2.5"><div className="flex items-start justify-between gap-2"><Link className={`min-w-0 ${waiting ? "font-bold" : "font-semibold"} text-ink hover:text-brand-600`} href={`/portal/support/${t.id}`}>{t.subject}</Link><span className={`pill shrink-0 ${tone}`}>{label}</span></div>
                {r ? <p className="mt-0.5 truncate text-slate-500"><b className="text-slate-700">{name(r.author_id)}:</b> {r.body}</p> : null}
                <p className="text-xs text-slate-400">{when(r?.created_at ?? t.updated_at)}</p></li>);
          })}</ul> : <p className="muted text-sm">No help requests yet. <Link className="text-brand-600 underline" href="/portal/support">Report an issue</Link> and the team replies here.</p>}
        </section>
        <section className="card"><div className="mb-2 flex items-center justify-between gap-2"><h2 className="font-bold text-navy">Class chats</h2><Link className="text-sm font-semibold text-brand-600 underline" href="/portal/classes">Live meetings</Link></div>
          {chats.length ? <ul className="divide-y divide-line text-sm">{chats.map((m) => {
            const s = sessions?.find((x) => x.id === m.session_id), c = mine.find((x) => x.batch === s?.batch_id);
            return (
              <li key={m.session_id} className="py-2.5"><div className="flex items-start justify-between gap-2"><Link className="min-w-0 font-semibold text-ink hover:text-brand-600" href="/portal/classes">{s?.title || "Class"}{c ? <span className="font-normal text-slate-500"> · {c.title}</span> : null}</Link><span className="pill shrink-0 bg-mist text-slate-600">{m.n}</span></div>
                <p className="mt-0.5 truncate text-slate-500"><b className="text-slate-700">{name(m.author_id)}:</b> {m.body}</p>
                <p className="text-xs text-slate-400">{when(m.created_at)}</p></li>);
          })}</ul> : <p className="muted text-sm">No class chat in the last 30 days. During a live class, the chat sits under it on Live meetings.</p>}
        </section>
      </div>
    </>
  );
}
