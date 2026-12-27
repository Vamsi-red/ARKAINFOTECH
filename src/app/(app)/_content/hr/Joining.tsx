import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { moveAsset, saveJoining } from "@/app/actions/hr";
import { ASSET_KINDS, JOINING_STEPS, niceDay } from "@/lib/hr";
import { day } from "@/components/app/ui";

// On an employee's page (HR): their joining checklist and the company assets they hold.
export default async function Joining({ id, base }: { id: string; base: string }) {
  const sb = await createClient(), back = `${base}/${id}#joining`;
  const [{ data: done }, { data: held }, { data: free }] = await Promise.all([
    sb.from("onboarding_steps").select("step, done_at").eq("user_id", id),
    sb.from("assets").select("id, kind, name, serial, issued_on").eq("holder_id", id).order("issued_on"),
    sb.from("assets").select("id, kind, name, serial").is("holder_id", null).order("kind").order("name"),
  ]);
  const steps = Object.entries(JOINING_STEPS), n = steps.filter(([k]) => done?.some((d) => d.step === k)).length;
  return (
    <section id="joining" className="card mt-6 grid scroll-mt-6 gap-6 lg:grid-cols-2">
      <form action={saveJoining}><input type="hidden" name="user_id" value={id} /><input type="hidden" name="back" value={back} />
        <h2 className="font-bold text-navy">Joining checklist <span className="font-normal text-slate-500">({n} of {steps.length})</span></h2>
        <div className="mt-2 space-y-1.5">{steps.map(([k, l]) => { const d = done?.find((x) => x.step === k); return (
          <label key={k} className="flex items-start gap-2 text-sm"><input type="checkbox" name="step" value={k} defaultChecked={!!d} className="mt-0.5 h-4 w-4" /><span>{l}{d ? <span className="text-xs text-slate-500"> · {day(d.done_at)}</span> : null}</span></label>); })}</div>
        <button className="btn mt-3">Save checklist</button>
      </form>
      <div>
        <h2 className="font-bold text-navy">Company assets with them</h2>
        {held?.length ? <ul className="mt-2 divide-y divide-line text-sm">{held.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5"><span><b>{a.name}</b> · {ASSET_KINDS[a.kind as keyof typeof ASSET_KINDS]}{a.serial ? ` · ${a.serial}` : ""}{a.issued_on ? <span className="text-slate-500"> · since {niceDay(a.issued_on)}</span> : null}</span>
            <form action={moveAsset}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="back" value={back} /><input type="hidden" name="holder_id" value="" />
              <button className="text-xs font-semibold text-brand-600 underline">Returned</button></form></li>))}</ul>
          : <p className="muted mt-2 text-sm">None.</p>}
        {free?.length ? <form action={moveAsset} className="mt-3 flex flex-wrap items-end gap-2"><input type="hidden" name="back" value={back} /><input type="hidden" name="holder_id" value={id} />
          <label className="block min-w-52 flex-1"><span className="label">Hand over from the office</span><select className="input" name="id" required defaultValue="">
            <option value="" disabled>Choose…</option>{free.map((a) => <option key={a.id} value={a.id}>{a.name} · {ASSET_KINDS[a.kind as keyof typeof ASSET_KINDS]}{a.serial ? ` · ${a.serial}` : ""}</option>)}</select></label>
          <button className="btn">Hand over</button></form> : null}
        <p className="muted mt-2 text-xs"><Link href="/hr/assets" className="underline">All assets</Link>: add new ones there.</p>
      </div>
    </section>
  );
}
