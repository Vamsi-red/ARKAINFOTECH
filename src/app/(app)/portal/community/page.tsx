import type { Metadata } from "next";
import Link from "next/link";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { myCourses } from "@/lib/learning";
import { day, Empty, PageTitle } from "@/components/app/ui";

export const metadata: Metadata = { title: "Community" };
const KINDS: Record<string, string> = { qa: "Question", intro: "Introduction", project: "Project" };

// Every course community in one place: each course's room, and the newest posts across them (RLS: only courses with access).
export default async function Community() {
  const { profile } = await requireStudent("/portal/community");
  const sb = await createClient(), mine = await myCourses(sb, profile.id);
  const { data: posts } = mine.length ? await sb.from("discussion_posts").select("id, course_id, kind, title, created_at, discussion_replies(count)").in("course_id", mine.map((c) => c.id)).order("created_at", { ascending: false }).limit(30) : { data: [] };
  return (
    <>
      <PageTitle title="Community" sub="Ask questions, introduce yourself and share projects with everyone on your courses." />
      {!mine.length ? <Empty>Join a course to get into its community.</Empty> : <>
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{mine.map((c) => (
          <Link key={c.id} href={`/portal/courses/${c.slug}/community`} className="card block hover:ring-brand">
            <p className="font-bold text-navy">{c.title}</p><p className="muted mt-1 text-sm">{(posts ?? []).filter((p) => p.course_id === c.id).length ? "Open the community" : "No posts yet. Start one"}</p></Link>))}
        </div>
        <section className="card"><h2 className="mb-2 font-bold text-navy">Latest posts</h2>
          {posts?.length ? <ul className="divide-y divide-line text-sm">{posts.map((p) => {
            const c = mine.find((m) => m.id === p.course_id), replies = p.discussion_replies[0]?.count ?? 0;
            return (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0"><Link className="font-semibold text-ink hover:text-brand-600" href={`/portal/courses/${c?.slug}/community?tab=${p.kind}#p-${p.id}`}>{p.title}</Link>
                  <p className="text-xs text-slate-500">{KINDS[p.kind] ?? "Post"} · {c?.title} · {day(p.created_at)}</p></div>
                <span className="pill bg-mist text-slate-600">{replies} {replies === 1 ? "reply" : "replies"}</span>
              </li>);
          })}</ul> : <p className="muted text-sm">Nothing posted yet. Be the first.</p>}
        </section>
      </>}
    </>
  );
}
