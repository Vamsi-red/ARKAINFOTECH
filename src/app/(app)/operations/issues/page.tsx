import type { Metadata } from "next";
import { requireOps } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { updateIssue } from "@/app/actions/operations";
import { ISSUE_AREA, ISSUE_STATUS, type IssueArea } from "@/lib/ops";
import { STAFF_ROLES } from "@/lib/hr";
import { PRIORITY, type Priority } from "@/lib/work";
import { Flash, PageTitle, when } from "@/components/app/ui";

export const metadata: Metadata = { title: "Issues" };

// The issue desk: what the team reports (IT, building, equipment, supplies). Give it to someone, work on it, resolve it with a note.
export default async function Issues({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; tab?: string }> }) {
  await requireOps();
  const sp = await searchParams, done = sp.tab === "resolved", db = createAdminClient(); // role checked above
  const [{ data: issues }, { data: team }] = await Promise.all([
    db.from("issues").select("*").order("created_at", { ascending: false }).limit(500),
    db.from("profiles").select("id, full_name, email").in("role", [...STAFF_ROLES]).eq("is_demo", false).order("full_name"),
  ]);
  const all = issues ?? [], open = all.filter((i) => i.status !== "resolved"), rank = { high: 0, normal: 1, low: 2 } as Record<string, number>;
  const list = done ? all.filter((i) => i.status === "resolved").slice(0, 100) : open.sort((a, b) => rank[a.priority] - rank[b.priority] || a.created_at.localeCompare(b.created_at));
  const nm = (id: string | null) => { const p = (team ?? []).find((x) => x.id === id); return p?.full_name || p?.email || "-"; };
  const photos = list.map((i) => i.photo_path).filter((x): x is string => !!x);
  const signed = photos.length ? (await db.storage.from("work-files").createSignedUrls(photos, 3600)).data ?? [] : [];
  return (
    <>
      <PageTitle title="Issues" sub="What the team reports from My Work → Requests. Give each to someone (they get a bell and email), and resolve it with what was done: whoever reported it is told." />
      <Flash ok={sp.ok} error={sp.error} />
      <nav className="mb-4 flex flex-wrap gap-2 text-sm">{[["", `Open (${open.length})`], ["resolved", "Resolved"]].map(([k, l]) => <a key={k} href={k ? `?tab=${k}` : "?"} className={`rounded-full px-3 py-1.5 font-semibold ${(k === "resolved") === done ? "bg-brand text-white" : "bg-white text-navy ring-1 ring-line"}`}>{l}</a>)}</nav>
      {list.length ? <div className="space-y-3">{list.map((i) => { const s = ISSUE_STATUS[i.status as keyof typeof ISSUE_STATUS], ph = i.photo_path ? signed.find((x) => x.path === i.photo_path)?.signedUrl : null; return (
        <section key={i.id} id={`i-${i.id}`} className="card scroll-mt-6 text-sm">
          <div className="flex flex-wrap items-center gap-2"><span className={`size-2.5 rounded-full ${PRIORITY[i.priority as Priority][1]}`} title={`${PRIORITY[i.priority as Priority][0]} priority`} />
            <b className="text-navy">{i.title}</b><span className={`pill ${s[1]}`}>{s[0]}</span>{i.priority === "high" ? <span className="pill bg-red-50 text-red-700">Urgent</span> : null}</div>
          <p className="muted">{ISSUE_AREA[i.area as IssueArea]}{i.place ? ` · ${i.place}` : ""} · {nm(i.raised_by)} · {when(i.created_at)}{i.assignee_id ? ` · with ${nm(i.assignee_id)}` : ""}</p>
          {i.details ? <p className="mt-1 whitespace-pre-line text-slate-700">{i.details}</p> : null}
          {ph ? <p className="mt-1"><a className="text-brand-600 underline" href={ph} target="_blank" rel="noopener noreferrer">Photo</a></p> : null}
          {i.status === "resolved" ? <p className="mt-1 text-emerald-800">Done: {i.resolution}{i.resolved_at ? <span className="muted"> · {when(i.resolved_at)}</span> : null}</p> : (
            <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-line pt-3">
              <form action={updateIssue} className="flex items-end gap-2"><input type="hidden" name="id" value={i.id} /><input type="hidden" name="act" value="assign" /><input type="hidden" name="from" value="ops" />
                <label className="block"><span className="label">Give to</span><select className="input !h-9" name="assignee_id" defaultValue={i.assignee_id ?? ""}><option value="">Nobody</option>{(team ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</select></label>
                <button className="btn-ghost !h-9">Save</button></form>
              {i.status === "open" ? <form action={updateIssue}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="act" value="doing" /><input type="hidden" name="from" value="ops" /><button className="btn-ghost !h-9">Start</button></form> : null}
              <form action={updateIssue} className="flex min-w-64 flex-1 items-end gap-2"><input type="hidden" name="id" value={i.id} /><input type="hidden" name="act" value="resolve" /><input type="hidden" name="from" value="ops" />
                <input className="input !h-9 flex-1" name="resolution" maxLength={1000} required placeholder="What was done" aria-label={`What was done about ${i.title}`} /><button className="btn !h-9">Resolved</button></form>
            </div>)}
        </section>); })}</div> : <p className="muted card text-center">{done ? "Nothing resolved yet." : "No open issues."}</p>}
    </>
  );
}
