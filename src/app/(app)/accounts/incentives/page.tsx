import type { Metadata } from "next";
import { requireFinance } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { PAY_METHODS, monthLabel } from "@/lib/accounts";
import { periodStats } from "@/lib/sales-team";
import { payIncentive } from "@/app/actions/accounts";
import { Flash, PageTitle, Stat, paise } from "@/components/app/ui";

export const metadata: Metadata = { title: "Sales incentives" };
const back = (ym: string, n: number) => { const [y, m] = ym.split("-").map(Number), d = new Date(Date.UTC(y, m - 1 - n, 1)); return d.toISOString().slice(0, 7); };

// A finished month's sales incentives (worked out by the sales rules): pay each one as an expense, unless it's in that month's payroll.
export default async function Incentives({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; m?: string }> }) {
  await requireFinance();
  const sp = await searchParams, today = todayIST(), last = back(today.slice(0, 7), 1);
  const ym = sp.m && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.m) && sp.m <= last ? sp.m : last, month = `${ym}-01`;
  const db = createAdminClient(); // role checked above
  const [stats, { data: slips }, { data: payouts }] = await Promise.all([
    periodStats([month]),
    db.from("payslips").select("user_id, incentive, payroll_runs!inner(status)").eq("month", month).gt("incentive", 0),
    db.from("incentive_payouts").select("user_id, amount, paid_at, expense_id").eq("month", month),
  ]);
  const rows = stats.filter((r) => r.incentive > 0 || payouts?.some((p) => p.user_id === r.id)).sort((a, b) => b.incentive - a.incentive);
  const state = (id: string) => { const p = payouts?.find((x) => x.user_id === id), s = slips?.find((x) => x.user_id === id); return p ? (s ? "payroll" : "paid") : s ? "payroll" : "due"; };
  const due = rows.filter((r) => state(r.id) === "due"), round = (n: number) => Math.round(n / 100) * 100;
  return (
    <>
      <PageTitle title="Sales incentives" sub="Each finished month's incentives, worked out by the sales rules. Pay them here (one expense each), or HR adds them to that month's salary in Payroll.">
        <nav className="flex flex-wrap gap-2 text-sm">{[0, 1, 2, 3, 4, 5].map((n) => { const m = back(last, n); return <a key={m} href={`?m=${m}`} className={`rounded-full px-3 py-1.5 font-semibold ${m === ym ? "bg-brand text-white" : "bg-white text-navy ring-1 ring-line"}`}>{monthLabel(m)}</a>; })}</nav>
      </PageTitle>
      <Flash ok={sp.ok} error={sp.error} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label={`To pay · ${monthLabel(ym)}`} value={paise(due.reduce((a, r) => a + round(r.incentive), 0))} hint={`${due.length} ${due.length === 1 ? "person" : "people"}`} />
        <Stat label="Paid out" value={paise((payouts ?? []).filter((p) => !slips?.some((s) => s.user_id === p.user_id)).reduce((a, p) => a + p.amount, 0))} hint="as Sales incentives expenses or marked by an admin" />
        <Stat label="In payroll" value={paise((slips ?? []).reduce((a, s) => a + s.incentive, 0))} hint="paid with the salary" />
      </div>
      <section className="card overflow-x-auto p-0">
        {rows.length ? <table className="table min-w-[720px]"><thead><tr><th>Salesperson</th><th className="text-right">Collected</th><th className="text-right">Target</th><th className="text-right">Incentive</th><th>Paid</th></tr></thead>
          <tbody>{rows.map((r) => { const s = state(r.id), p = payouts?.find((x) => x.user_id === r.id); return (
            <tr key={r.id} className="align-top"><td className="font-semibold">{r.name}<p className="muted text-xs font-normal">{r.email}</p></td><td className="text-right">{paise(r.collected)}</td><td className="text-right">{r.targetRevenue ? paise(r.targetRevenue) : "-"}</td>
              <td className="text-right font-semibold">{paise(round(r.incentive))}</td>
              <td>{s === "payroll" ? <span className="pill bg-sky-50 text-sky-800">In {monthLabel(ym)} payroll</span> : s === "paid" ? <><span className="pill bg-emerald-50 text-emerald-700">Paid {paise(p!.amount)}</span><p className="muted text-xs">{p!.expense_id ? "in Expenses" : "marked by an admin"}</p></> : (
                <form action={payIncentive} className="flex flex-wrap items-center gap-2"><input type="hidden" name="user_id" value={r.id} /><input type="hidden" name="month" value={month} />
                  <input className="input !h-9 !w-36" type="date" name="paid_on" defaultValue={today} max={today} required aria-label={`Paid on, ${r.name}`} />
                  <select className="input !h-9 !w-32" name="paid_via" defaultValue="bank" aria-label={`Paid by, ${r.name}`}>{Object.entries(PAY_METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  <input className="input !h-9 !w-36" name="reference" maxLength={120} placeholder="UTR (optional)" aria-label={`Reference, ${r.name}`} /><button className="btn !h-9">Pay</button></form>)}</td></tr>); })}</tbody></table>
          : <p className="muted p-5 text-center">No incentives earned in {monthLabel(ym)}.</p>}
      </section>
      <p className="muted mt-3 text-xs">Deleting a Sales incentives expense in Expenses puts it back here as to pay. If HR&apos;s payroll for the month already has the incentive, it&apos;s paid with the salary and can&apos;t be paid twice.</p>
    </>
  );
}
