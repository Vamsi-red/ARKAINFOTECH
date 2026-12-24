import { createClient } from "@/lib/supabase/server";
import { askHr } from "@/app/actions/hr";
import { niceDay, REQUEST_KINDS, REQUEST_STATUS, type RequestKind } from "@/lib/hr";
import { Status, when } from "@/components/app/ui";

// My HR → Ask HR: fix a day's attendance, or ask for a letter, an ID card, an asset or anything else; and what came of earlier requests.
export default async function MyRequests({ me, today, flash }: { me: string; today: string; flash: React.ReactNode }) {
  const { data: mine } = await (await createClient()).from("hr_requests").select("*").eq("user_id", me).order("created_at", { ascending: false }).limit(15);
  return (
    <div id="requests" className="mt-6 grid scroll-mt-6 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <form action={askHr} className="card space-y-3">
        <h2 className="font-bold text-navy">Ask HR</h2>
        {flash}
        <label className="block"><span className="label">What do you need?</span>
          <select className="input" name="kind" required defaultValue="">{[["", "Choose…"], ...Object.entries(REQUEST_KINDS)].map(([k, l]) => <option key={k} value={k} disabled={!k}>{l}</option>)}</select></label>
        <fieldset className="rounded-xl bg-mist p-3">
          <legend className="text-xs font-semibold text-slate-600">Fixing attendance? The day and the right times (IST)</legend>
          <div className="grid grid-cols-3 gap-2">
            <label className="block"><span className="label">Day</span><input className="input" type="date" name="day" max={today} /></label>
            <label className="block"><span className="label">In</span><input className="input" type="time" name="check_in" /></label>
            <label className="block"><span className="label">Out</span><input className="input" type="time" name="check_out" /></label>
          </div>
          <p className="muted mt-1 text-xs">Leave a time empty to keep what&apos;s there.</p>
        </fieldset>
        <label className="block"><span className="label">Details</span><textarea className="input min-h-16" name="details" required maxLength={500} placeholder="e.g. Forgot to check out; left at 7 pm." /></label>
        <button className="btn">Send to HR</button>
      </form>
      <section className="card overflow-x-auto">
        <h2 className="font-bold text-navy">My requests to HR</h2>
        {mine?.length ? <ul className="mt-2 divide-y divide-line text-sm">{mine.map((r) => (
          <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
            <div className="min-w-0"><p className="font-semibold">{REQUEST_KINDS[r.kind as RequestKind]}{r.day ? ` · ${niceDay(r.day)}` : ""}{r.check_in || r.check_out ? <span className="font-normal text-slate-500"> · {r.check_in?.slice(0, 5) ?? "–"} to {r.check_out?.slice(0, 5) ?? "–"}</span> : null}</p>
              <p className="text-slate-600">{r.details}</p>{r.note ? <p className="text-xs text-slate-500">HR: “{r.note}”</p> : null}<p className="muted text-xs">{when(r.created_at)}</p></div>
            <Status s={REQUEST_STATUS[r.status][1]} label={REQUEST_STATUS[r.status][0]} />
          </li>))}</ul> : <p className="muted mt-2 text-sm">Nothing asked yet.</p>}
      </section>
    </div>
  );
}
