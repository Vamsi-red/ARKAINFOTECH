import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty, Flash, PageTitle, when } from "@/components/app/ui";
import { readAllNotes } from "@/app/actions/student";
import PushToggle from "./PushToggle";

export const metadata: Metadata = { title: "Notifications" };

// The student's bell: replies from trainers, reviews, refunds, reminders. Opening one marks it read (/n/[id]).
export default async function Notifications({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const [{ profile }, sp] = await Promise.all([requireStudent("/portal/notifications"), searchParams]);
  const { data: list } = await (await createClient()).from("notifications").select("id, title, body, url, read_at, created_at").eq("user_id", profile.id).order("created_at", { ascending: false }).limit(100);
  const unread = (list ?? []).filter((n) => !n.read_at).length;
  return (
    <>
      <PageTitle title="Notifications" sub={unread ? `${unread} unread` : "You're all caught up."} />
      <Flash ok={sp.ok} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <PushToggle vapid={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ""} />
        {unread ? <form action={readAllNotes}><button className="btn-ghost !py-2 text-sm">Mark all as read</button></form> : null}
      </div>
      {list?.length ? <ul className="card divide-y divide-line p-0">{list.map((n) => (
        <li key={n.id}><a href={`/n/${n.id}`} className={`flex gap-3 px-5 py-3.5 hover:bg-mist ${n.read_at ? "" : "bg-sky-50/50"}`}>
          <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-brand"}`} aria-label={n.read_at ? undefined : "unread"} />
          <span className="min-w-0 flex-1"><span className={`block text-sm ${n.read_at ? "text-slate-700" : "font-semibold text-navy"}`}>{n.title}</span>
            {n.body ? <span className="muted line-clamp-2 block text-sm">{n.body}</span> : null}
            <span className="muted mt-0.5 block text-xs">{when(n.created_at)}</span></span></a></li>))}</ul>
        : <Empty>Nothing yet. Replies from your trainer, reviews of your work and reminders show up here.</Empty>}
    </>
  );
}
