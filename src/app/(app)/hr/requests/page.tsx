import type { Metadata } from "next";
import { requireHr } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { decideRequest, postAnnouncement, removeAnnouncement } from "@/app/actions/hr";
import { niceDay, REQUEST_KINDS, REQUEST_STATUS, STAFF_ROLES, type RequestKind } from "@/lib/hr";
import { Flash, PageTitle, Status, when } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";

export const metadata: Metadata = { title: "Requests" };

// Requests from the team (fix a day's attendance, letters, ID cards, assets, anything else) and announcements to everyone.
export default async function Requests({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { user } = await requireHr();
  const sp = await searchParams, today = todayIST();
  const sb = await createClient();
  const [{ data: open }, { data: done }, { data: people }, { data: news }] = await Promise.all([
    sb.from("hr_requests").select("*").eq("status", "open").order("created_at"),
    sb.from("hr_requests").select("*").neq("status", "open").order("decided_at", { ascending: false }).limit(20),
    sb.from("profiles").select("id, full_name, email").in("role", [...STAFF_ROLES]),
    sb.from("announcements").select("*").eq("audience", "staff").order("created_at", { ascending: false }).limit(20),
  ]);
  const name = (id: string | null) => { const p = people?.find((x) => x.id === id); return p ? p.full_name || p.email || "-" : "-"; };
  const what = (r: NonNullable<typeof open>[number]) => <>
    <p className="font-semibold">{name(r.user_id)} · <span className="font-normal">{REQUEST_KINDS[r.kind as RequestKind]}</span></p>
    {r.kind === "correction" ? <p className="text-sm">{niceDay(r.day!)}: in <b>{r.check_in?.slice(0, 5) ?? "keep"}</b>, out <b>{r.check_out?.slice(0, 5) ?? "keep"}</b></p> : null}
    <p className="text-sm text-slate-600">{r.details}</p><p className="muted text-xs">{when(r.created_at)}</p></>;
  return (
    <>
      <PageTitle title="Requests" sub="What the team has asked HR for. Approving an attendance correction fixes that day; for anything else, mark it done once it's handled. They get a bell and an email either way." />
      <Flash ok={sp.ok} error={sp.error} />
      <section className="card mb-6">
        <h2 className="font-bold text-navy">Waiting for HR ({open?.length ?? 0})</h2>
        {open?.length ? <div className="divide-y divide-line">{open.map((r) => (
          <div key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div className="min-w-0">{what(r)}</div>
            {r.user_id === user.id ? <p className="muted text-sm">Your own request: another HR person or an admin answers it.</p>
              : <form action={decideRequest} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={r.id} />
                <input className="input !h-9 w-56" name="note" maxLength={300} placeholder="Note (needed to turn down)" aria-label="Note" />
                <button className="btn !h-9" name="decision" value="done">{r.kind === "correction" ? "Approve and fix" : "Mark done"}</button>
                <button className="btn-ghost !h-9" name="decision" value="reject">Turn down</button>
              </form>}
          </div>))}</div> : <p className="muted mt-2 text-sm">Nothing waiting.</p>}
      </section>

      <div className="mb-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <form id="announcements" action={postAnnouncement} className="card scroll-mt-6 space-y-3">
          <h2 className="font-bold text-navy">Announce to the team</h2>
          <p className="muted text-sm">Shows at the top of everyone&apos;s My HR until the end date, and rings their bell.</p>
          <label className="block"><span className="label">Title</span><input className="input" name="title" required minLength={3} maxLength={120} placeholder="e.g. Office closed on Friday" /></label>
          <label className="block"><span className="label">Message</span><textarea className="input min-h-20" name="body" required maxLength={1000} /></label>
          <label className="block max-w-xs"><span className="label">Show until (optional)</span><input className="input" type="date" name="until" min={today} /></label>
          <button className="btn">Post announcement</button>
        </form>
        <section className="card">
          <h2 className="font-bold text-navy">Announcements</h2>
          {news?.length ? <ul className="mt-2 divide-y divide-line text-sm">{news.map((a) => (
            <li key={a.id} className="flex items-start justify-between gap-3 py-2.5">
              <div className="min-w-0"><p className="font-semibold">{a.title}{a.until && a.until < today ? <span className="ml-2 text-xs font-normal text-slate-400">ended</span> : null}</p><p className="whitespace-pre-line text-slate-600">{a.body}</p>
                <p className="muted text-xs">{when(a.created_at)}{a.until ? ` · until ${niceDay(a.until)}` : ""}</p></div>
              <form action={removeAnnouncement}><input type="hidden" name="id" value={a.id} /><Confirm message="Remove this announcement?" className="text-sm text-red-600 underline">Remove</Confirm></form>
            </li>))}</ul> : <p className="muted mt-2 text-sm">None yet.</p>}
        </section>
      </div>

      <section className="card overflow-x-auto">
        <h2 className="font-bold text-navy">Recently answered</h2>
        {done?.length ? <div className="divide-y divide-line">{done.map((r) => (
          <div key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div className="min-w-0">{what(r)}{r.note ? <p className="text-xs text-slate-500">Note: “{r.note}”</p> : null}</div>
            <div className="text-right"><Status s={REQUEST_STATUS[r.status][1]} label={REQUEST_STATUS[r.status][0]} /><p className="muted mt-1 text-xs">{name(r.decided_by)} · {when(r.decided_at)}</p></div>
          </div>))}</div> : <p className="muted mt-2 text-sm">Nothing yet.</p>}
      </section>
    </>
  );
}
