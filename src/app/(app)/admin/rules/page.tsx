import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { AUTOMATION, LIMITS, approvalLimits, automation } from "@/lib/rules";
import { saveAutomation, saveLimits } from "@/app/actions/admin";
import { Flash, PageTitle } from "@/components/app/ui";

export const metadata: Metadata = { title: "Rules" };

// What runs by itself every morning (9:00 IST) and who may approve how much. Nothing here sends anything when saved.
export default async function Rules({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  const [sp, rules, lim] = await Promise.all([searchParams, automation(), approvalLimits()]);
  return (
    <>
      <PageTitle title="Rules" sub="What happens by itself every morning at 9:00, and how much each team can approve on its own." />
      <Flash ok={sp.ok} error={sp.error} />
      <form action={saveAutomation} className="card mb-6">
        <h2 className="font-bold text-navy">Automatic rules</h2>
        <p className="muted mb-2 text-sm">Turn a rule off to stop it from the next morning. Bells and emails people already got stay.</p>
        <ul className="divide-y divide-line">{Object.entries(AUTOMATION).map(([k, r]) => (
          <li key={k} className="flex flex-wrap items-center gap-3 py-3">
            <label className="flex min-w-0 flex-1 items-start gap-3"><input type="checkbox" name={`${k}_on`} defaultChecked={rules[k].on} className="mt-1 h-4 w-4" />
              <span><span className="font-semibold text-navy">{r.label}</span><span className="muted block text-sm">{r.who}</span></span></label>
            {r.n ? <label className="flex items-center gap-2 text-sm"><input className="input !h-9 !w-20" type="number" name={`${k}_n`} min={r.n.min} max={r.n.max} defaultValue={rules[k].n} aria-label={`${r.label}: ${r.n.label}`} />{r.n.label}</label> : null}
          </li>))}</ul>
        <button className="btn mt-3">Save rules</button>
        <p className="muted mt-3 text-xs">Set elsewhere: reassigning leads nobody contacted in time (<Link className="underline" href="/admin/sales#rules">Sales team → Rules</Link>),
          the missed daily report reminder and probation length (<Link className="underline" href="/hr/leave#settings">HR → Leave → Settings</Link>), and automatic certificates (<Link className="underline" href="/admin/batches">Batches</Link>).
          Each person can also turn off email alerts, the morning summary and class reminders for themselves in their settings.</p>
      </form>
      <form id="limits" action={saveLimits} className="card scroll-mt-6">
        <h2 className="font-bold text-navy">Approval limits</h2>
        <p className="muted mb-3 text-sm">Leave empty for no limit. Admins can always approve. Nobody approves their own request.</p>
        <div className="grid gap-4 sm:grid-cols-3">{Object.entries(LIMITS).map(([k, l]) => (
          <label key={k} className="block"><span className="label">{l.label}</span>
            <span className="flex items-center gap-2"><span className="muted">₹</span><input className="input" name={k} inputMode="numeric" defaultValue={lim[k as keyof typeof lim] ? lim[k as keyof typeof lim] / 100 : ""} placeholder="No limit" /></span>
            <span className="muted mt-1 block text-xs">{l.who}.</span></label>))}</div>
        <button className="btn mt-4">Save limits</button>
        <p className="muted mt-3 text-xs">Sales discounts have their own limit in <Link className="underline" href="/admin/sales#rules">Sales team → Rules</Link>.</p>
      </form>
    </>
  );
}
