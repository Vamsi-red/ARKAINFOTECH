import type { Metadata } from "next";
import { requireBatchArea } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageTitle } from "@/components/app/ui";

export const metadata: Metadata = { title: "My batches" };
const when = (d: string) => new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const nowIso = () => new Date().toISOString();

export default async function TrainerHome() {
  const { profile } = await requireBatchArea("/trainer");
  const sb = await createClient();
  const { data: batches } = await sb.from("batches").select("id, name, starts_on, ends_on, schedule, courses(title)").eq("trainer_id", profile.id).order("starts_on", { ascending: false });
  const ids = (batches ?? []).map((b) => b.id), now = nowIso();
  const [{ data: next }, { data: tasks }, { data: enrol }] = ids.length ? await Promise.all([
    sb.from("class_sessions").select("batch_id, starts_at, meet_url, title").in("batch_id", ids).gte("starts_at", now).order("starts_at"),
    sb.from("assignments").select("id, batch_id, submissions(status)").in("batch_id", ids),
    sb.from("enrolments").select("batch_id").in("batch_id", ids).eq("status", "active"),
  ]) : [{ data: [] }, { data: [] }, { data: [] }];
  const count = (bid: string) => (enrol ?? []).filter((e) => e.batch_id === bid).length;
  const toReview = (bid: string) => (tasks ?? []).filter((t) => t.batch_id === bid).flatMap((t) => t.submissions).filter((s) => s.status === "submitted").length;
  return (
    <>
      <PageTitle title={`Hi ${(profile.full_name || "there").split(" ")[0]}`} sub="Your batches: take attendance, share class links and recordings, review assignments." />
      <div className="grid gap-4 lg:grid-cols-2">{(batches ?? []).map((b) => {
        const n = (next ?? []).find((s) => s.batch_id === b.id), r = toReview(b.id);
        return (
          <a key={b.id} href={`/trainer/batches/${b.id}`} className="card block transition hover:ring-2 hover:ring-navy/20">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">{b.courses?.title}</p>
            <p className="mt-1 text-lg font-bold text-navy">{b.name}</p>
            <p className="muted text-sm">{b.starts_on}{b.ends_on ? ` to ${b.ends_on}` : ""}{b.schedule ? ` · ${b.schedule}` : ""} · {count(b.id)} student{count(b.id) === 1 ? "" : "s"}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <span className="pill bg-mist text-navy">{n ? `Next class: ${when(n.starts_at)}` : "No upcoming class"}</span>
              {r ? <span className="pill bg-amber-50 text-amber-800">{r} to review</span> : null}
            </div>
          </a>);
      })}</div>
      {!batches?.length ? <p className="muted card text-center">No batches assigned to you yet. The admin picks the trainer on each batch.</p> : null}
    </>
  );
}
