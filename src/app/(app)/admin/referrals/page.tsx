import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { referralRule, referralSteps } from "@/lib/referrals";
import { markReferralPaid, saveReferralRule } from "@/app/actions/referrals";
import { Flash, PageTitle, Stat, paise, when } from "@/components/app/ui";

export const metadata: Metadata = { title: "Referrals" };

export default async function Referrals({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const sb = await createClient();
  const [rule, { data: rows }, { count: codes }] = await Promise.all([
    referralRule(),
    sb.from("referrals").select("*, referrer:profiles!referrals_referrer_id_fkey(full_name, email, phone), referred:profiles!referrals_referred_id_fkey(full_name), payments(amount, courses(title))").order("created_at", { ascending: false }),
    sb.from("coupons").select("id", { count: "exact", head: true }).not("referrer_id", "is", null),
  ]);
  const all = rows ?? [], pending = all.filter((r) => r.status === "pending");
  const board = [...all.reduce((m, r) => {
    const k = r.referrer_id, cur = m.get(k) ?? { name: r.referrer?.full_name || r.referrer?.email || "-", phone: r.referrer?.phone, n: 0, owed: 0, paid: 0 };
    cur.n++; if (r.status === "pending") cur.owed += r.reward; else cur.paid += r.reward; m.set(k, cur); return m;
  }, new Map<string, { name: string; phone?: string | null; n: number; owed: number; paid: number }>()).values()].sort((a, b) => b.n - a.n);
  return (
    <>
      <PageTitle title="Referrals" sub="Students share their own code. A friend who pays with it gets a discount, and the student earns a reward you pay out." />
      <Flash ok={sp.ok} error={sp.error} />
      <form action={saveReferralRule} className="card mb-6">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-bold text-navy">Programme</h2>
          <span className={`pill ${rule.enabled ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{rule.enabled ? "on" : "off"}</span>
        </div>
        <p className="muted mt-1 text-sm">{rule.enabled
          ? "Every student sees their own code on their dashboard and under Refer a friend in their menu."
          : "Students don't see a referral code yet. Tick Programme on and save to give every student their own code."}</p>
        <div className="mt-3 flex flex-wrap items-end gap-3 text-sm">
          <label className="flex items-center gap-2 pb-2.5"><input type="checkbox" name="enabled" defaultChecked={rule.enabled} /> Programme on</label>
          <label className="block"><span className="label">Friend&apos;s discount (₹)</span><input className="input !h-10 w-32" type="number" name="discount" min={1} defaultValue={rule.discount} /></label>
          <label className="block"><span className="label">Reward per paying friend (₹)</span><input className="input !h-10 w-32" type="number" name="reward" min={0} defaultValue={rule.reward} /></label>
          <button className="btn">Save</button>
        </div>
        <ol className="mt-4 grid gap-3 border-t border-line pt-4 text-sm md:grid-cols-3">{referralSteps(rule).map(([t, d], i) => (
          <li key={t} className="flex gap-2.5"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-mist text-xs font-bold text-brand-600">{i + 1}</span>
            <div><p className="font-semibold text-navy">{t}</p><p className="text-slate-600">{d}</p></div></li>))}</ol>
        <p className="muted mt-3 text-xs">This is what students read under Refer a friend.</p>
      </form>
      {all.length ? <>
        <form action={markReferralPaid} className="card mb-6 p-0"><h2 className="px-4 pt-4 font-bold text-navy">Rewards to pay{pending.length ? ` (${pending.length})` : ""}</h2>
          {pending.length ? <><table className="table mt-3"><thead><tr><th></th><th>Student to pay</th><th>Friend who paid</th><th>Reward</th><th>When</th></tr></thead>
            <tbody>{pending.map((r) => <tr key={r.id}><td><input type="checkbox" name="id" value={r.id} defaultChecked aria-label="Select" /></td>
              <td>{r.referrer?.full_name || r.referrer?.email}<p className="muted text-xs">{r.referrer?.phone ?? "No phone"}</p></td>
              <td>{r.referred?.full_name}<p className="muted text-xs">{r.payments?.courses?.title}</p></td><td>{paise(r.reward)}</td><td className="whitespace-nowrap">{when(r.created_at)}</td></tr>)}</tbody></table>
            <div className="p-4"><button className="btn">Mark ticked as paid</button></div></> : <p className="muted px-4 pt-2 pb-4 text-sm">Nothing to pay right now.</p>}</form>
        <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3">
          <Stat label="Students with a code" value={codes ?? 0} />
          <Stat label="Friends who paid" value={all.length} />
          <Stat label="Rewards to pay" value={paise(pending.reduce((a, r) => a + r.reward, 0))} hint={`${paise(all.filter((r) => r.status === "paid").reduce((a, r) => a + r.reward, 0))} paid so far`} />
        </div>
        <section className="card p-0"><h2 className="px-4 pt-4 font-bold text-navy">Top referrers</h2>
          <table className="table mt-3"><thead><tr><th>Student</th><th>Friends who paid</th><th>To pay</th><th>Paid</th></tr></thead>
            <tbody>{board.map((b) => <tr key={b.name + b.phone}><td>{b.name}<p className="muted text-xs">{b.phone ?? ""}</p></td><td>{b.n}</td><td>{paise(b.owed)}</td><td>{paise(b.paid)}</td></tr>)}</tbody></table></section>
      </> : <p className="muted card text-center text-sm">No referrals yet.{rule.enabled ? ` ${codes ?? 0} student${codes === 1 ? " has" : "s have"} a code so far: it is made the first time they open their dashboard.` : ""}</p>}
    </>
  );
}
