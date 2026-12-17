import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { referralRule } from "@/lib/referrals";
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
      <PageTitle title="Referrals" sub="Every student gets a personal code in their portal. A friend who pays with it gets a discount; the student earns a reward you pay out (UPI, cash or a fee discount)." />
      <Flash ok={sp.ok} error={sp.error} />
      <form action={saveReferralRule} className="card mb-6 flex flex-wrap items-end gap-3 text-sm">
        <label className="flex items-center gap-2 pb-2.5"><input type="checkbox" name="enabled" defaultChecked={rule.enabled} /> Programme on</label>
        <label className="block"><span className="label">Friend&apos;s discount (₹)</span><input className="input !h-10 w-32" type="number" name="discount" min={1} defaultValue={rule.discount} /></label>
        <label className="block"><span className="label">Reward per paying friend (₹)</span><input className="input !h-10 w-32" type="number" name="reward" min={0} defaultValue={rule.reward} /></label>
        <button className="btn">Save</button>
      </form>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3">
        <Stat label="Students with a code" value={codes ?? 0} />
        <Stat label="Paid referrals" value={all.length} />
        <Stat label="Rewards to pay" value={paise(pending.reduce((a, r) => a + r.reward, 0))} hint={`${paise(all.filter((r) => r.status === "paid").reduce((a, r) => a + r.reward, 0))} paid so far`} />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card overflow-x-auto"><h2 className="mb-3 font-bold text-navy">Leaderboard</h2>
          {board.length ? <table className="table"><thead><tr><th>Student</th><th>Friends who paid</th><th>To pay</th><th>Paid</th></tr></thead>
            <tbody>{board.map((b) => <tr key={b.name + b.phone}><td>{b.name}<p className="muted text-xs">{b.phone ?? ""}</p></td><td>{b.n}</td><td>{paise(b.owed)}</td><td>{paise(b.paid)}</td></tr>)}</tbody></table>
            : <p className="muted">No referrals yet. Codes appear under “Refer a friend” in each student&apos;s portal once the programme is on.</p>}</section>
        <form action={markReferralPaid} className="card overflow-x-auto"><h2 className="mb-3 font-bold text-navy">Rewards to pay</h2>
          {pending.length ? <><table className="table"><thead><tr><th></th><th>Referrer</th><th>Friend</th><th>Reward</th><th>When</th></tr></thead>
            <tbody>{pending.map((r) => <tr key={r.id}><td><input type="checkbox" name="id" value={r.id} defaultChecked aria-label="Select" /></td><td>{r.referrer?.full_name}</td><td>{r.referred?.full_name}<p className="muted text-xs">{r.payments?.courses?.title}</p></td><td>{paise(r.reward)}</td><td className="whitespace-nowrap">{when(r.created_at)}</td></tr>)}</tbody></table>
            <button className="btn mt-3">Mark ticked as paid</button></> : <p className="muted">Nothing to pay right now.</p>}</form>
      </div>
    </>
  );
}
