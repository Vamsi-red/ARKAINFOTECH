import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Empty, Flash, PageTitle, when } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import { deleteAnnouncement, postAnnouncement } from "@/app/actions/support";
import { todayIST } from "@/lib/enquiry-query";
import { niceDay } from "@/lib/hr";

export const metadata: Metadata = { title: "Announcements" };

export default async function Announcements({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const db = createAdminClient(), today = todayIST();
  const [{ data: list }, { data: courses }, { data: batches }] = await Promise.all([
    db.from("announcements").select("*, courses(title), batches(name), profiles(full_name)").neq("audience", "staff").order("created_at", { ascending: false }).limit(100),
    db.from("courses").select("id, title").order("sort_order"),
    db.from("batches").select("id, name, courses(title)").or(`ends_on.is.null,ends_on.gte.${today}`).order("starts_on"),
  ]);
  return (
    <>
      <PageTitle title="Announcements" sub="Shown on students' dashboards: everyone, one course or one batch. To email them too, use Broadcasts." />
      <Flash ok={sp.ok} error={sp.error} />
      <form action={postAnnouncement} className="card mb-6 grid max-w-3xl gap-4 sm:grid-cols-2">
        <label className="block sm:col-span-2"><span className="label">Title</span><input className="input" name="title" required minLength={3} maxLength={150} /></label>
        <label className="block sm:col-span-2"><span className="label">Message</span><textarea className="input min-h-28" name="body" required maxLength={4000} /></label>
        <label className="block"><span className="label">Who sees it</span>
          <select className="input" name="to" defaultValue="students"><option value="students">All students</option>
            <optgroup label="Students of a course">{(courses ?? []).map((c) => <option key={c.id} value={`course:${c.id}`}>{c.title}</option>)}</optgroup>
            <optgroup label="One batch">{(batches ?? []).map((b) => <option key={b.id} value={`batch:${b.id}`}>{b.name}{b.courses ? ` · ${b.courses.title}` : ""}</option>)}</optgroup></select></label>
        <label className="block"><span className="label">Show until (optional)</span><input className="input" type="date" name="until" min={today} /></label>
        <div className="sm:col-span-2"><button className="btn">Post announcement</button></div>
      </form>
      {list?.length ? <ul className="max-w-3xl space-y-3">{list.map((a) => { const over = a.until && a.until < today; return (
        <li key={a.id} className={`card ${over ? "opacity-60" : ""}`}>
          <div className="flex flex-wrap items-start justify-between gap-2"><p className="font-semibold text-navy">{a.title}</p>
            <form action={deleteAnnouncement}><input type="hidden" name="id" value={a.id} /><Confirm message="Remove this announcement?" className="text-sm text-red-600 underline">Remove</Confirm></form></div>
          <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{a.body}</p>
          <p className="muted mt-2 text-xs">{a.courses ? a.courses.title : a.batches ? `Batch ${a.batches.name}` : "All students"} · {when(a.created_at)}{a.profiles ? ` by ${a.profiles.full_name}` : ""}
            {a.until ? ` · ${over ? "ended" : "until"} ${niceDay(a.until)}` : ""}</p></li>); })}</ul> : <Empty>No announcements yet.</Empty>}
    </>
  );
}
