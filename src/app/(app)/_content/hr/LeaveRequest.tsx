import { decideLeave } from "@/app/actions/hr";
import { LEAVE_KINDS, LEAVE_STATUS, niceDay, type LeaveKind } from "@/lib/hr";
import { Status } from "@/components/app/ui";
import type { Tables } from "@/lib/database.types";

// One leave request with approve / reject (and an optional note). Used for a manager's approvals and on HR's leave page.
export default function LeaveRequest({ r, name, back, extra }: { r: Tables<"leave_requests">; name: string; back: string; extra?: string }) {
  return (
    <div className="flex flex-wrap items-start gap-4 py-3">
      <div className="min-w-56 flex-1">
        <p className="font-semibold text-navy">{name} <span className="font-normal text-slate-500">· {LEAVE_KINDS[r.kind as LeaveKind]}{r.half_day ? " (half day)" : ""}</span></p>
        <p className="text-sm">{r.from_day === r.to_day ? niceDay(r.from_day) : `${niceDay(r.from_day)} – ${niceDay(r.to_day)}`} · <b>{Number(r.days)} day{Number(r.days) === 1 ? "" : "s"}</b>{extra ? <span className="text-slate-500"> · {extra}</span> : null}</p>
        <p className="mt-1 text-sm text-slate-600">“{r.reason}”</p>
      </div>
      <form action={decideLeave} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={back} />
        <input className="input !h-10 w-48" name="note" maxLength={300} placeholder="Note (optional)" aria-label={`Note for ${name}`} />
        <button name="decision" value="approve" className="btn !h-10">Approve</button>
        <button name="decision" value="reject" className="btn-ghost !h-10 text-red-700">Reject</button>
        <Status s={LEAVE_STATUS[r.status][1]} label={LEAVE_STATUS[r.status][0]} />
      </form>
    </div>
  );
}
