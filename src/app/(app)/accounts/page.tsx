import type { Metadata } from "next";
import Link from "next/link";
import { requireFinance } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { accountsSettings, allRows, financeYear, fyLabel, fyOf, monthLabel, type MonthRow } from "@/lib/accounts";
import { saveAccountsSettings } from "@/app/actions/accounts";
import { Flash, PageTitle, Stat, paise, Downloads } from "@/components/app/ui";

export const metadata: Metadata = { title: "Accounts" };

const Row = ({ r, bold, thisMonth }: { r: MonthRow; bold?: boolean; thisMonth: string }) => (
  <tr className={bold ? "font-bold" : r.month === thisMonth ? "bg-mist" : ""}><td className="whitespace-nowrap">{r.month === "Total" ? "Total" : monthLabel(r.month)}</td>
    <td className="text-right">{paise(r.collected)}</td><td className="text-right text-slate-500">{paise(r.gst)}</td><td className="text-right">{r.refunds ? `−${paise(r.refunds)}` : "-"}</td>
    <td className="text-right">{r.expenses ? `−${paise(r.expenses)}` : "-"}</td><td className="text-right text-slate-500">{paise(r.salaries)}</td><td className="text-right text-slate-500">{paise(r.expenseGst)}</td>
    <td className={`text-right ${r.net < 0 ? "text-red-700" : "text-emerald-700"}`}>{r.net < 0 ? "−" : ""}{paise(Math.abs(r.net))}</td></tr>
);


// The year in money: collected, refunded, spent and what's left, by month (Indian financial year), plus what's waiting.
export default async function AccountsHome({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; fy?: string }> }) {
  await requireFinance();
  const sp = await searchParams;
  const db = createAdminClient(); // role checked above
  const today = todayIST(), current = fyOf(today), pick = Number(sp.fy);
  const fy = Number.isInteger(pick) && pick <= current && pick >= current - 5 ? pick : current;
  const [year, dues, cash, open, refunds, s] = await Promise.all([
    financeYear(fy),
    allRows((a, b) => db.from("instalments").select("amount, due_on").is("payment_id", null).order("id").range(a, b)),
    db.from("cash_logs").select("amount").eq("status", "pending"),
    db.from("expenses").select("amount, status").in("status", ["submitted", "approved"]),
    db.from("refunds").select("amount").eq("status", "pending"),
    accountsSettings(),
  ]);
  const sum = (r: { amount: number }[] | null) => (r ?? []).reduce((a, x) => a + x.amount, 0);
  const claims = (open.data ?? []).filter((e) => e.status === "submitted"), bills = (open.data ?? []).filter((e) => e.status === "approved");
  const overdue = dues.filter((d) => d.due_on < today);
  const waiting: [number, number, string, string][] = [
    [cash.data?.length ?? 0, sum(cash.data), "cash payment", "/accounts/dues#cash"],
    [claims.length, sum(claims), "expense claim", "/accounts/expenses#claims"],
    [bills.length, sum(bills), "bill", "/accounts/expenses#topay"],
    [refunds.data?.length ?? 0, sum(refunds.data), "refund", "/accounts/refunds#pending"],
  ];
  const verb: Record<string, string> = { "cash payment": "to confirm", "expense claim": "to approve", bill: "to pay", refund: "to pay out" };
  const months = year.rows.filter((r) => r.month <= today.slice(0, 7));
  const t = year.total;

  return (
    <>
      <PageTitle title="Accounts" sub={`${fyLabel(fy)} (April to March). Money counted on the day it was paid.`}>
        <form method="get" className="flex gap-2"><select className="input !w-auto" name="fy" defaultValue={fy} aria-label="Financial year">
          {Array.from({ length: 6 }, (_, i) => current - i).map((y) => <option key={y} value={y}>{fyLabel(y)}</option>)}</select><button className="btn-ghost">Show</button></form>
        <Downloads href={`/accounts/export?kind=summary&fy=${fy}`} label="Export (CSV)" />
      </PageTitle>
      <Flash ok={sp.ok} error={sp.error} />

      {waiting.some(([n]) => n) ? <section className="card mb-6 border-l-4 border-amber-400"><h2 className="font-bold text-navy">Waiting for you</h2>
        <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">{waiting.filter(([n]) => n).map(([n, amt, what, href]) => (
          <li key={what}><Link className="text-brand-600 underline" href={href}>{n} {what}{n === 1 ? "" : "s"} {verb[what]}</Link> <span className="text-slate-500">· {paise(amt)}</span></li>))}</ul>
      </section> : null}

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <Stat label="Collected" value={paise(t.collected)} hint={`GST in it ${paise(t.gst)}`} />
        <Stat label="Refunded" value={paise(t.refunds)} />
        <Stat label="Spent" value={paise(t.expenses)} hint={`Salaries ${paise(t.salaries)}`} />
        <Stat label="Net" value={<span className={`whitespace-nowrap ${t.net < 0 ? "text-red-700" : ""}`}>{t.net < 0 ? "−" : ""}{paise(Math.abs(t.net))}</span>} hint="Collected − refunded − spent" />
        <Stat label="Outstanding dues" value={paise(sum(dues))} hint={<Link className="underline" href="/accounts/dues">{paise(sum(overdue))} overdue</Link>} />
      </div>

      <section className="card mb-6 overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">By month</h2>
        <table className="table mt-2"><thead><tr><th>Month</th><th className="text-right">Collected</th><th className="text-right">GST in it</th><th className="text-right">Refunds</th>
          <th className="text-right">Spent</th><th className="text-right">Salaries</th><th className="text-right">GST paid</th><th className="text-right">Net</th></tr></thead>
          <tbody>{months.map((r) => <Row key={r.month} r={r} thisMonth={today.slice(0, 7)} />)}<Row r={t} bold thisMonth="" /></tbody></table>
        {!months.length ? <p className="muted p-6 text-center">This financial year hasn&apos;t started yet.</p> : null}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card"><h2 className="mb-3 font-bold text-navy">Spent by category</h2>
          {year.byCategory.length ? <ul className="divide-y divide-line text-sm">{year.byCategory.map(([c, a]) => (
            <li key={c} className="flex justify-between py-2"><span>{c}</span><span className="font-semibold">{paise(a)}</span></li>))}</ul>
            : <p className="muted text-sm">No expenses paid in {fyLabel(fy)} yet. <Link className="underline" href="/accounts/expenses">Record one</Link>.</p>}
        </section>
        <section id="settings" className="card scroll-mt-6"><h2 className="font-bold text-navy">Receipt details</h2>
          <p className="muted mb-3 text-sm">Printed on every payment receipt. Leave empty if you&apos;re not registered for GST.</p>
          <form action={saveAccountsSettings} className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
            <label className="block"><span className="label">GSTIN</span><input className="input uppercase" name="gstin" defaultValue={s.gstin} maxLength={15} placeholder="36ABCDE1234F1Z5" /></label>
            <label className="block"><span className="label">SAC code</span><input className="input" name="sac" defaultValue={s.sac} inputMode="numeric" maxLength={8} placeholder="999293" /></label>
            <button className="btn">Save</button>
          </form>
        </section>
      </div>
    </>
  );
}
