import { askToPublish, decidePublish } from "@/app/actions/admin";
import { Status, day } from "@/components/app/ui";
import type { Area } from "./area";

type Row = { id: string; published: boolean; review_at: string | null; review_note: string | null };

// Where a course or blog post stands: live, waiting for an admin's approval, sent back with a note, or a draft.
export const reviewState = (r: Row) => (r.published ? "published" : r.review_at ? "waiting" : r.review_note ? "sent back" : "draft");
export const ReviewPill = ({ row }: { row: Row }) => {
  const s = reviewState(row);
  return <Status s={s === "waiting" ? "follow_up" : s === "sent back" ? "failed" : s} label={s === "waiting" ? "waiting for approval" : s} />;
};

// The approval box on a draft's page: content managers send it for approval (or take it back); admins approve it or send it back.
export default function Review({ kind, row, base, isAdmin, by }: { kind: "course" | "post"; row: Row; base: Area; isAdmin: boolean; by?: string | null }) {
  if (row.published) return null;
  const what = kind === "post" ? "post" : "course";
  const hidden = <><input type="hidden" name="base" value={base} /><input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={row.id} /></>;
  if (row.review_at) return (
    <section id="review" className="card mb-6 scroll-mt-6 border-l-4 border-amber-400">
      <p className="font-semibold text-navy">Waiting for approval</p>
      <p className="muted text-sm">{isAdmin ? `Sent by ${by ?? "the content manager"} on ${day(row.review_at)}. Read the ${what} below, then approve it to put it on the website, or send it back saying what to change.`
        : `Sent on ${day(row.review_at)}. An admin will approve it or send it back with a note. You can keep editing meanwhile.`}</p>
      {isAdmin ? (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <form action={decidePublish}>{hidden}<input type="hidden" name="decision" value="approve" /><button className="btn">Approve and publish</button></form>
          <form action={decidePublish} className="flex min-w-0 flex-1 flex-wrap items-end gap-2">{hidden}<input type="hidden" name="decision" value="back" />
            <label className="block min-w-0 flex-1 basis-56"><span className="label">What to change</span><input className="input" name="note" maxLength={500} required placeholder="e.g. Add a cover image and the batch dates" /></label>
            <button className="btn-ghost">Send back</button></form>
        </div>
      ) : <form action={askToPublish} className="mt-3">{hidden}<input type="hidden" name="withdraw" value="1" /><button className="btn-ghost">Take it back</button></form>}
    </section>
  );
  if (isAdmin) return row.review_note ? <p className="mb-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">Sent back to the content manager: “{row.review_note}”</p> : null;
  return (
    <section id="review" className={`card mb-6 scroll-mt-6 border-l-4 ${row.review_note ? "border-red-400" : "border-line"}`}>
      {row.review_note ? <><p className="font-semibold text-navy">Sent back by an admin</p><p className="text-sm">“{row.review_note}”</p></> : <p className="font-semibold text-navy">Draft</p>}
      <p className="muted text-sm">An admin puts {what}s on the website. When it&apos;s ready, send it for approval{row.review_note ? " again" : ""}.</p>
      <form action={askToPublish} className="mt-3">{hidden}<button className="btn">Send for approval</button></form>
    </section>
  );
}
