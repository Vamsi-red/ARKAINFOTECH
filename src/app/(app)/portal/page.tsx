import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Empty, Flash, PageTitle, Stat, Status, inr, paise, when } from "@/components/app/ui";

export const metadata: Metadata = { title: "Dashboard" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ ok?: string; welcome?: string }> }) {
  const sp = await searchParams;
  const { profile } = await requireStudent();
  const sb = await createClient();
  const [{ data: enrolments }, { data: payments }, { data: courses }] = await Promise.all([
    sb.from("enrolments").select("*, courses(*)").eq("student_id", profile.id).eq("status", "active").order("created_at", { ascending: false }),
    sb.from("payments").select("*, courses(title)").eq("student_id", profile.id).order("created_at", { ascending: false }).limit(5),
    sb.from("courses").select("*").eq("published", true).order("sort_order"),
  ]);
  const mine = new Set((enrolments ?? []).map((e) => e.course_id));
  const suggestions = (courses ?? []).filter((c) => !mine.has(c.id)).slice(0, 3);
  const spent = (payments ?? []).filter((p) => p.status === "paid").reduce((a, p) => a + p.amount, 0);
  return (
    <>
      <PageTitle title={`Hi ${profile.full_name.split(" ")[0] || "there"} 👋`} sub="Your learning at a glance." />
      <Flash ok={sp.welcome ? "Your account is ready. Pick a course to get started." : sp.ok} />
      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <Stat label="Enrolled courses" value={enrolments?.length ?? 0} />
        <Stat label="Payments" value={(payments ?? []).filter((p) => p.status === "paid").length} hint={spent ? `${paise(spent)} total` : undefined} />
        <Stat label="Available courses" value={courses?.length ?? 0} />
      </div>

      <h2 className="mb-3 text-lg font-bold text-navy">My courses</h2>
      {enrolments?.length ? (
        <div className="mb-10 grid gap-4 md:grid-cols-2">
          {enrolments.map((e) => e.courses && (
            <a key={e.id} href={`/portal/courses/${e.courses.slug}`} className="card flex gap-4 transition hover:ring-brand">
              {e.courses.image_url ? <img src={e.courses.image_url.replace(/w=\d+/, "w=300")} alt="" className="h-20 w-24 shrink-0 rounded-lg object-cover" /> : null}
              <div><p className="font-semibold text-navy">{e.courses.title}</p><p className="muted mt-1">Enrolled {when(e.created_at)}</p>
                <p className="mt-2 text-sm font-semibold text-brand-600">Open course →</p></div>
            </a>
          ))}
        </div>
      ) : <div className="mb-10"><Empty>You are not enrolled in any course yet. <a className="font-semibold text-brand-600 underline" href="/portal/browse">Browse courses</a></Empty></div>}

      {suggestions.length ? <>
        <h2 className="mb-3 text-lg font-bold text-navy">Recommended for you</h2>
        <div className="mb-10 grid gap-4 md:grid-cols-3">{suggestions.map((c) => (
          <div key={c.id} className="card flex flex-col"><p className="font-semibold text-navy">{c.title}</p><p className="muted mt-1 flex-1">{c.summary}</p>
            <div className="mt-4 flex items-center justify-between"><b>{inr(c.fee)}</b><a className="btn" href={`/checkout/${c.slug}`}>Buy now</a></div></div>
        ))}</div></> : null}

      {payments?.length ? <>
        <h2 className="mb-3 text-lg font-bold text-navy">Recent payments</h2>
        <div className="card overflow-x-auto p-0"><table className="table"><thead><tr><th>Date</th><th>Course</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>{payments.map((p) => <tr key={p.id}><td>{when(p.created_at)}</td><td>{p.courses?.title}</td><td>{paise(p.amount)}</td><td><Status s={p.status} /></td></tr>)}</tbody></table></div></> : null}
    </>
  );
}
