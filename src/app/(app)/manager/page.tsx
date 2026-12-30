import type { Metadata } from "next";
import { requireEditor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { PageTitle, Stat, when } from "@/components/app/ui";
import { createAdminClient } from "@/lib/supabase/admin";
import { ReviewPill, reviewState } from "../_content/Review";
import { contentHealth } from "@/lib/content-health";
import HealthList from "@/components/app/HealthList";

export const metadata: Metadata = { title: "Content manager" };

const NAMES: Record<string, string> = { courses: "Course", tracks: "Track", batches: "Batch", course_resources: "Course material", posts: "Blog post", trainers: "Trainer", testimonials: "Review", placements: "Placement", site_content: "Website content" };
const VERB = { insert: "added", update: "changed", delete: "deleted" } as const;
const ORDER = ["sent back", "draft", "waiting"]; // what needs fixing first, then what to finish, then what the admin has

export default async function ManagerHome() {
  const { profile } = await requireEditor("/manager");
  const sb = await createClient();
  const [{ data: courses }, { data: posts }, { count: trainers }, { count: reviews }, { data: batches }] = await Promise.all([
    sb.from("courses").select("id, title, published, review_at, review_note, updated_at").order("sort_order"),
    sb.from("posts").select("id, title, published, review_at, review_note, updated_at").order("updated_at", { ascending: false }),
    sb.from("trainers").select("id", { count: "exact", head: true }),
    sb.from("testimonials").select("id", { count: "exact", head: true }).eq("published", true),
    sb.from("batches").select("id, course_id, starts_on").gte("starts_on", todayIST()),
  ]);
  // who changed what on the website lately (change_log is admin-only, so read it with the service client after the editor check above)
  const [issues, { data: log }] = await Promise.all([contentHealth("/manager"),
    createAdminClient().from("change_log").select("id, table_name, row_id, label, action, changed, diff, actor_name, at").in("table_name", Object.keys(NAMES)).order("id", { ascending: false }).limit(8)]);
  const pending = [...(courses ?? []).map((c) => ({ ...c, href: `/manager/courses/${c.id}`, kind: "Course" })), ...(posts ?? []).map((p) => ({ ...p, href: `/manager/blog/${p.id}`, kind: "Blog post" }))]
    .filter((x) => !x.published).sort((a, b) => ORDER.indexOf(reviewState(a)) - ORDER.indexOf(reviewState(b)) || b.updated_at.localeCompare(a.updated_at));
  const waiting = pending.filter((x) => x.review_at).length, back = pending.filter((x) => reviewState(x) === "sent back").length;
  // "published", "sent for approval", "sent back"… or which fields changed
  const said = (r: NonNullable<typeof log>[number]) => {
    const d = (r.diff ?? {}) as Record<string, unknown[]>, now = (k: string) => d[k]?.[1];
    if (r.action !== "update") return VERB[r.action as keyof typeof VERB] ?? r.action;
    if (r.changed.includes("published")) return now("published") ? "published" : "unpublished";
    if (r.changed.includes("review_at")) return now("review_at") ? "sent for approval" : now("review_note") ? "sent back" : "taken back from approval";
    const what = r.changed.filter((c) => c !== "updated_at" && !c.startsWith("review_")).slice(0, 4).map((c) => c.replace(/_id$/, "").replaceAll("_", " "));
    return r.table_name === "site_content" || !what.length ? "changed" : `changed: ${what.join(", ")}`;
  };
  const link = (t: string, id: string | null) => (!id ? null : t === "courses" ? `/manager/courses/${id}` : t === "posts" ? `/manager/blog/${id}` : t === "site_content" ? `/manager/content#${id}` : null);
  return (
    <>
      <PageTitle title={`Hi ${profile.full_name.split(" ")[0] || "there"}`} sub="Fix what was sent back, finish drafts, and keep courses and pages up to date.">
        <a className="btn-ghost" href="/manager/blog/new">+ New blog post</a><a className="btn-ghost" href="/" target="_blank" rel="noopener">View website</a>
      </PageTitle>
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card"><h2 className="mb-1 font-bold text-navy">Your drafts and approvals {back ? <span className="pill ml-1 bg-red-50 text-red-700">{back} sent back</span> : null}</h2>
          <p className="muted mb-3 text-sm">{waiting ? `${waiting} waiting for an admin's approval` : "Nothing waiting for approval"}{back ? ` · ${back} sent back to you` : ""}. Admins put courses and posts on the website.</p>
          {pending.length ? <ul className="divide-y divide-line">{pending.slice(0, 8).map((x) => (
            <li key={x.id} className="flex items-center justify-between gap-3 py-2.5"><span className="min-w-0"><a className="font-medium hover:text-brand-600" href={x.href}>{x.title}</a> <span className="text-xs text-slate-500">{x.kind}</span>
              {reviewState(x) === "sent back" ? <span className="block truncate text-xs text-red-700">“{x.review_note}”</span> : null}</span>
              <ReviewPill row={x} /></li>))}</ul> : <p className="muted">Every course and post is live.</p>}
          {pending.length > 8 ? <p className="muted mt-2 text-xs">And {pending.length - 8} more in <a className="underline" href="/manager/courses">Courses</a> and <a className="underline" href="/manager/blog">Blog</a>.</p> : null}</section>
        <section className="card"><h2 className="mb-3 font-bold text-navy">Content health {issues.length ? <span className="pill ml-1 bg-amber-50 text-amber-800">{issues.length} to fix</span> : null}</h2>
          <HealthList issues={issues} limit={10} /></section>
      </div>
      <div className="my-6 grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Courses" value={(courses ?? []).filter((c) => c.published).length} hint={`${(courses ?? []).filter((c) => !c.published).length} not live`} />
        <Stat label="Blog posts" value={(posts ?? []).filter((p) => p.published).length} hint={`${(posts ?? []).filter((p) => !p.published).length} not live`} />
        <Stat label="Upcoming batches" value={batches?.length ?? 0} />
        <Stat label="Trainers · reviews" value={`${trainers ?? 0} · ${reviews ?? 0}`} />
      </div>
      <section className="card"><h2 className="mb-3 font-bold text-navy">Recent updates</h2>
          {log?.length ? <ul className="divide-y divide-line text-sm">{log.map((r) => {
            const href = link(r.table_name, r.row_id);
            return <li key={r.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
              <span>{NAMES[r.table_name]} {href && r.action !== "delete" ? <a className="font-medium underline-offset-4 hover:underline" href={href}>{r.label ?? ""}</a> : <b>{r.label ?? ""}</b>} {said(r)}</span>
              <span className="text-xs text-slate-500">by {r.actor_name ?? "the website"} · {when(r.at)}</span></li>;
          })}</ul> : <p className="muted">No changes yet.</p>}</section>
    </>
  );
}
