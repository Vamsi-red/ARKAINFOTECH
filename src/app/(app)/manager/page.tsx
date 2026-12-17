import type { Metadata } from "next";
import { requireEditor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageTitle, Stat, Status, day } from "@/components/app/ui";
import { contentHealth } from "@/lib/content-health";
import HealthList from "@/components/app/HealthList";

export const metadata: Metadata = { title: "Content manager" };

export default async function ManagerHome() {
  const { profile } = await requireEditor("/manager");
  const sb = await createClient();
  const [{ data: courses }, { data: posts }, { count: trainers }, { count: reviews }, { data: batches }] = await Promise.all([
    sb.from("courses").select("id, title, published, updated_at").order("sort_order"),
    sb.from("posts").select("id, title, published, updated_at").order("updated_at", { ascending: false }),
    sb.from("trainers").select("id", { count: "exact", head: true }),
    sb.from("testimonials").select("id", { count: "exact", head: true }).eq("published", true),
    sb.from("batches").select("id, course_id, starts_on").gte("starts_on", new Date().toISOString().slice(0, 10)),
  ]);
  const issues = await contentHealth("/manager");
  return (
    <>
      <PageTitle title={`Hi ${profile.full_name.split(" ")[0] || "there"}`} sub="Keep the website's courses, blog and pages up to date.">
        <a className="btn" href="/manager/blog/new">+ New blog post</a><a className="btn-ghost" href="/" target="_blank" rel="noopener">View website</a>
      </PageTitle>
      <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Courses" value={(courses ?? []).filter((c) => c.published).length} hint={`${(courses ?? []).filter((c) => !c.published).length} drafts`} />
        <Stat label="Blog posts" value={(posts ?? []).filter((p) => p.published).length} hint={`${(posts ?? []).filter((p) => !p.published).length} drafts`} />
        <Stat label="Upcoming batches" value={batches?.length ?? 0} />
        <Stat label="Trainers · reviews" value={`${trainers ?? 0} · ${reviews ?? 0}`} />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card"><h2 className="mb-3 font-bold text-navy">Content health {issues.length ? <span className="pill ml-1 bg-amber-50 text-amber-800">{issues.length} to fix</span> : null}</h2>
          <HealthList issues={issues} /></section>
        <section className="card"><div className="mb-3 flex items-center justify-between"><h2 className="font-bold text-navy">Recent posts</h2><a className="text-sm text-brand-600 underline" href="/manager/blog">All</a></div>
          {posts?.length ? <ul className="divide-y divide-line">{posts.slice(0, 6).map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-2.5"><a className="font-medium hover:text-brand-600" href={`/manager/blog/${p.id}`}>{p.title}</a>
              <span className="flex shrink-0 items-center gap-2"><Status s={p.published ? "published" : "draft"} /><span className="muted">{day(p.updated_at)}</span></span></li>))}</ul>
            : <p className="muted">No posts yet.</p>}</section>
      </div>
    </>
  );
}
