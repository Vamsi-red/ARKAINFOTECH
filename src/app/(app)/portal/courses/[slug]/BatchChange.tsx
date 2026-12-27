import { createAdminClient } from "@/lib/supabase/admin";
import { askBatchChange, withdrawBatchChange } from "@/app/actions/student";
import { dayLabel } from "@/lib/periods";
import { day } from "@/components/app/ui";

// Ask to move to another batch of this course (or to be put in one). One open request at a time; an admin decides.
export default async function BatchChange({ enrolmentId, courseId, slug, current, today }: { enrolmentId: string; courseId: string; slug: string; current: string | null; today: string }) {
  const db = createAdminClient();
  const [{ data: batches }, { data: reqs }] = await Promise.all([
    db.from("batches").select("id, name, starts_on, schedule, seats").eq("course_id", courseId).eq("published", true).or(`ends_on.is.null,ends_on.gte.${today}`).order("starts_on"),
    db.from("batch_requests").select("id, status, note, created_at, to_batch, batches!batch_requests_to_batch_fkey(name)").eq("enrolment_id", enrolmentId).order("created_at", { ascending: false }).limit(1),
  ]);
  const others = await Promise.all((batches ?? []).filter((b) => b.id !== current).map(async (b) => ({ ...b, taken: (await db.rpc("seats_taken", { b: b.id })).data ?? 0 })));
  const open = others.filter((b) => !b.seats || b.taken < b.seats), last = reqs?.[0];
  if (!open.length && last?.status !== "pending") return null;
  return (
    <details id="batch-change" className="card mb-6 scroll-mt-6" open={last?.status === "pending"}>
      <summary className="cursor-pointer text-lg font-bold text-navy">{current ? "Need a different batch?" : "Join a batch"}</summary>
      {last?.status === "pending" ? (
        <form action={withdrawBatchChange} className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <input type="hidden" name="id" value={last.id} /><input type="hidden" name="slug" value={slug} />
          <span>You asked to move to <b>{last.batches?.name}</b> on {day(last.created_at)}. Waiting for the Arka team.</span>
          <button className="btn-ghost !py-1.5">Withdraw</button>
        </form>
      ) : (
        <>
          {last?.status === "declined" ? <p className="mt-3 rounded-xl bg-mist px-4 py-3 text-sm text-slate-600">Your last request ({last.batches?.name}) wasn&apos;t approved{last.note ? `: ${last.note}` : "."}</p> : null}
          <p className="muted mt-2 text-sm">{current ? "Classes clash with work or college? Ask to move to another batch of this course. Your progress and payments stay as they are." : "Pick the batch you'd like to join."}</p>
          <form action={askBatchChange} className="mt-3 grid gap-3 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end">
            <input type="hidden" name="slug" value={slug} />
            <label className="block"><span className="label">Batch</span>
              <select className="input" name="to_batch" required defaultValue=""><option value="" disabled>Choose…</option>
                {open.map((b) => <option key={b.id} value={b.id}>{b.name} · starts {dayLabel(b.starts_on)}{b.schedule ? ` · ${b.schedule}` : ""}{b.seats ? ` · ${b.seats - b.taken} seats left` : ""}</option>)}</select></label>
            <label className="block"><span className="label">Why?</span><input className="input" name="reason" required minLength={2} maxLength={500} placeholder="My office timings changed" /></label>
            <button className="btn">Send request</button>
          </form>
        </>
      )}
    </details>
  );
}
