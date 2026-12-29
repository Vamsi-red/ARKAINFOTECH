import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { accessOpen } from "@/lib/lms-core";
import { Flash, PageTitle, when } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import Uploader from "@/components/app/Uploader";
import { isOurImage } from "@/lib/media";
import { addPost, addReply, removePost } from "@/app/actions/community";

export const metadata: Metadata = { title: "Community" };
const TABS = { qa: ["Q&A", "Ask the class and your trainers"], intro: ["Introductions", "Say hello: where you're from and what you want to learn"], project: ["Projects", "Show what you built: a GitHub link, a demo, a write-up"] } as const;
type Kind = keyof typeof TABS;

// A course's discussions: Q&A, introductions and project showcase, for its students, trainers and admins.
export default async function Community({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string; ok?: string; error?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const { profile } = await requireStudent(`/portal/courses/${slug}/community`);
  const sb = await createClient();
  const { data: course } = await sb.from("courses").select("id, title, slug").eq("slug", slug).maybeSingle();
  if (!course) notFound();
  const kind: Kind = sp.tab && sp.tab in TABS ? (sp.tab as Kind) : "qa";
  const [{ data: e }, { data: mod }] = await Promise.all([
    sb.from("enrolments").select("access_until").eq("course_id", course.id).eq("student_id", profile.id).eq("status", "active").maybeSingle(),
    sb.rpc("moderates_course", { c: course.id }),
  ]);
  const here = `/portal/courses/${slug}`;
  if (!mod && !(e && accessOpen(e.access_until, todayIST())))
    return <div className="card max-w-xl"><h1 className="h1">{course.title}: community</h1><p className="muted mt-2">The community is for students of this course with access, and its trainers.</p><a className="btn mt-4" href={here}>Back to the course</a></div>;
  const { data: posts } = await sb.from("discussion_posts").select("*, discussion_replies(id, author_id, body, created_at)").eq("course_id", course.id).eq("kind", kind).order("created_at", { ascending: false }).limit(50);
  // names and roles of the people in the thread (students can't read each other's profiles)
  const ids = [...new Set((posts ?? []).flatMap((p) => [p.author_id, ...p.discussion_replies.map((r) => r.author_id)]))];
  const { data: people } = ids.length ? await createAdminClient().from("profiles").select("id, full_name, role").in("id", ids) : { data: [] };
  const who = (id: string) => { const p = people?.find((x) => x.id === id); return { name: id === profile.id ? "You" : p?.full_name || "A student", tag: p?.role === "trainer" ? "Trainer" : p?.role === "admin" ? "Arka team" : null }; };
  const By = ({ id, at }: { id: string; at: string }) => { const w = who(id); return <p className="text-xs text-slate-500"><b className="text-slate-700">{w.name}</b>{w.tag ? <span className="pill ml-1 bg-sky-50 !px-1.5 !py-0 text-navy">{w.tag}</span> : null} · {when(at)}</p>; };
  const remove = (id: string, author: string, reply = false) => author === profile.id || mod ? (
    <form action={removePost}><input type="hidden" name="id" value={id} /><input type="hidden" name="slug" value={slug} /><input type="hidden" name="kind" value={kind} />{reply ? <input type="hidden" name="reply" value="1" /> : null}
      <Confirm message={reply ? "Remove this reply?" : "Remove this post and its replies?"} className="text-xs text-slate-500 underline">Remove</Confirm></form>) : null;
  return (
    <>
      <p className="mb-2"><a className="text-sm underline" href={here}>← {course.title}</a></p>
      <PageTitle title="Community" sub="Ask questions, introduce yourself and share your projects with everyone on this course. Be kind and helpful." />
      <Flash ok={sp.ok} error={sp.error} />
      <nav className="mb-6 flex gap-2 overflow-x-auto" aria-label="Community sections">{(Object.keys(TABS) as Kind[]).map((k) => (
        <a key={k} href={`?tab=${k}`} aria-current={k === kind ? "page" : undefined} className={`shrink-0 rounded-lg px-3 py-2 text-sm font-semibold ${k === kind ? "bg-brand text-white" : "text-slate-600 ring-1 ring-line hover:bg-mist"}`}>{TABS[k][0]}</a>))}</nav>
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <section className="space-y-4">
          {posts?.length ? posts.map((p) => (
            <article key={p.id} id={`p-${p.id}`} className="card scroll-mt-6">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="font-bold text-navy">{p.title}</h2><By id={p.author_id} at={p.created_at} /></div>{remove(p.id, p.author_id)}</div>
              <p className="mt-2 whitespace-pre-line text-sm text-slate-800">{p.body}</p>
              {p.url && isOurImage(p.url, "community") ? <a href={p.url} target="_blank" rel="noopener"><img src={p.url} alt={`Screenshot: ${p.title}`} className="mt-2 max-h-80 rounded-lg ring-1 ring-line" /></a>
                : p.url ? <a className="mt-2 inline-block break-all text-sm font-semibold text-brand-600 underline" href={p.url} target="_blank" rel="noopener noreferrer nofollow">{p.url}</a> : null}
              {p.discussion_replies.length ? <ul className="mt-4 space-y-3 border-l-2 border-line pl-4">{[...p.discussion_replies].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((r) => (
                <li key={r.id}><div className="flex items-start justify-between gap-3"><By id={r.author_id} at={r.created_at} />{remove(r.id, r.author_id, true)}</div>
                  <p className="mt-0.5 whitespace-pre-line text-sm text-slate-800">{r.body}</p></li>))}</ul> : null}
              <form action={addReply} className="mt-3 flex flex-wrap items-end gap-2"><input type="hidden" name="post_id" value={p.id} /><input type="hidden" name="slug" value={slug} /><input type="hidden" name="kind" value={kind} />
                <textarea className="input min-h-10 flex-1" name="body" required maxLength={2000} rows={1} placeholder={kind === "qa" ? "Answer or add to this…" : "Write a reply…"} aria-label={`Reply to ${p.title}`} />
                <button className="btn-ghost !py-2">Reply</button></form>
            </article>)) : <p className="card muted text-sm">Nothing here yet. Be the first to post.</p>}
          {posts?.length === 50 ? <p className="muted text-xs">Showing the latest 50.</p> : null}
        </section>
        <form action={addPost} className="card h-fit space-y-3 xl:sticky xl:top-6">
          <input type="hidden" name="course_id" value={course.id} /><input type="hidden" name="slug" value={slug} /><input type="hidden" name="kind" value={kind} />
          <h2 className="font-bold text-navy">{kind === "qa" ? "Ask a question" : kind === "intro" ? "Introduce yourself" : "Share a project"}</h2>
          <p className="muted text-xs">{TABS[kind][1]}. Everyone on this course can see it.</p>
          <label className="block"><span className="label">Title</span><input className="input" name="title" required minLength={3} maxLength={150} placeholder={kind === "qa" ? "e.g. Pod stuck in CrashLoopBackOff" : kind === "intro" ? "e.g. Hi from Hyderabad!" : "e.g. CI/CD pipeline for a Flask app"} /></label>
          <label className="block"><span className="label">{kind === "qa" ? "Details" : "Message"}</span><textarea className="input min-h-28" name="body" required maxLength={4000} /></label>
          {kind !== "intro" ? <Uploader bucket="public-media" folder={`community/${profile.id}`} name="url" accept="image/png,image/jpeg,image/webp" label="Screenshot from your computer, or a link (optional)" link /> : null}
          <button className="btn">Post</button>
        </form>
      </div>
    </>
  );
}
