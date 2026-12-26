import type { ReactNode } from "react";
import { createClient } from "@/lib/supabase/server";
import { myExit, resign } from "@/app/actions/exits";
import { todayIST } from "@/lib/enquiry-query";
import { addDays, EXIT_RATINGS, niceDay } from "@/lib/hr";
import Confirm from "@/components/app/Confirm";

// My HR: resign (HR confirms the last working day), then the notice period: handover notes, what to return and the exit interview.
export default async function MyExit({ me, notice, flash }: { me: string; notice: number; flash: ReactNode }) {
  const sb = await createClient(), today = todayIST();
  const { data: r } = await sb.from("resignations").select("*").eq("user_id", me).in("status", ["submitted", "accepted"]).maybeSingle();
  const { data: to } = r?.handover_to ? await sb.from("profiles").select("full_name, email").eq("id", r.handover_to).maybeSingle() : { data: null };
  const left = r?.last_day ? Math.round((Date.parse(r.last_day) - Date.parse(today)) / 864e5) : null;
  return (
    <section id="exit" className="mt-6 max-w-3xl scroll-mt-6">
      {flash ? <div className="mb-3">{flash}</div> : null}
      {!r ? <details className="card">
        <summary className="cursor-pointer font-semibold text-slate-600">Resign</summary>
        <form action={resign} className="mt-3 space-y-3">
          <p className="muted text-sm">The usual notice period is {notice} days. HR confirms your last working day.</p>
          <label className="block"><span className="label">Last working day you&apos;d like</span><input className="input max-w-xs" type="date" name="last_day" required min={today} defaultValue={addDays(today, notice)} /></label>
          <label className="block"><span className="label">Reason</span><textarea className="input min-h-20" name="reason" required maxLength={1000} /></label>
          <Confirm message="Send your resignation to HR?" className="btn">Send resignation</Confirm>
        </form>
      </details>
      : r.status === "submitted" ? <div className="card">
        <h2 className="font-bold text-navy">Your resignation</h2>
        <p className="mt-1 text-sm">Sent on {niceDay(r.created_at.slice(0, 10))}. Last day you asked for: <b>{niceDay(r.last_day_asked)}</b>. Waiting for HR to confirm.</p>
        <form action={myExit} className="mt-3"><input type="hidden" name="part" value="withdraw" /><Confirm message="Withdraw your resignation?" className="btn-ghost">Withdraw it</Confirm></form>
      </div>
      : <div className="card space-y-4">
        <div><h2 className="font-bold text-navy">Serving notice</h2>
          <p className="mt-1 text-sm">Your last working day is <b>{niceDay(r.last_day!)}</b>{left! > 0 ? ` (${left} day${left === 1 ? "" : "s"} to go)` : left === 0 ? " (today)" : ""}.{r.note ? ` HR: “${r.note}”` : ""}</p></div>
        <ul className="space-y-1 text-sm">
          <li>{r.handover_done ? "✓" : "○"} Handover{to ? ` to ${to.full_name || to.email}` : ""}</li>
          <li>{r.assets_returned ? "✓" : "○"} Return company things{r.assets ? `: ${r.assets}` : ""}</li>
          <li>{r.settled_on ? "✓" : "○"} Final settlement{r.settled_on ? ` on ${niceDay(r.settled_on)}` : ", worked out by HR"}</li>
        </ul>
        <form action={myExit} className="space-y-2 border-t border-line pt-3"><input type="hidden" name="part" value="handover" />
          <label className="block"><span className="label">Handover notes</span><textarea className="input min-h-24" name="handover_notes" maxLength={3000} defaultValue={r.handover_notes ?? ""} placeholder="Work in progress, where files are, who to contact for what. No passwords. HR passes these on to whoever takes over." /></label>
          <button className="btn-ghost">Save notes</button>
        </form>
        {r.exit_at ? <p className="border-t border-line pt-3 text-sm">Thank you for your exit feedback.</p>
          : <form action={myExit} className="space-y-2 border-t border-line pt-3"><input type="hidden" name="part" value="interview" />
            <h3 className="font-semibold text-navy">Exit interview</h3>
            <label className="block"><span className="label">How was your time here?</span><select className="input max-w-sm" name="exit_rating" required defaultValue=""><option value="" disabled>Pick one</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{EXIT_RATINGS[n]}</option>)}</select></label>
            <label className="block"><span className="label">What went well, and what should we change?</span><textarea className="input min-h-24" name="exit_feedback" required maxLength={2000} /></label>
            <button className="btn">Send feedback</button>
          </form>}
      </div>}
    </section>
  );
}
