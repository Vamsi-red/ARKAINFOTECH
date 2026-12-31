import type { Metadata } from "next";
import Link from "next/link";
import { requireFinance } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { accountsSettings, allRows, financeYear, fyLabel, fyOf, monthLabel, type MonthRow } from "@/lib/accounts";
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
  const [year, dues, cash, open, refunds, buy, s] = await Promise.all([
    financeYear(fy),
    allRows((a, b) => db.from("instalments").select("amount, due_on").is("payment_id", null).order("id").range(a, b)),
    db.from("cash_logs").select("amount").eq("status", "pending"),
    db.from("expenses").select("amount, status").in("status", ["submitted", "approved"]),
    db.from("refunds").select("amount").eq("status", "pending"),
    db.from("purchase_requests").select("amount:estimate").eq("status", "approved").is("expense_id", null),
    accountsSettings(),
  ]);
  const sum = (r: { amount: number }[] | null) => (r ?? []).reduce((a, x) => a + x.amount, 0);
  const claims = (open.data ?? []).filter((e) => e.status === "submitted"), bills = (open.data ?? []).filter((e) => e.status === "approved");
  const overdue = dues.filter((d) => d.due_on < today);
  // what Accounts has to act on, most urgent first; only the ones with something waiting show
  const waiting: [number, number, string, string, string][] = [
    [cash.data?.length ?? 0, sum(cash.data), "cash payment to confirm", "cash payments to confirm", "/accounts/dues#cash"],
    [refunds.data?.length ?? 0, sum(refunds.data), "refund to pay out", "refunds to pay out", "/accounts/refunds#pending"],
    [claims.length, sum(claims), "expense claim to approve", "expense claims to approve", "/accounts/expenses#claims"],
    [bills.length, sum(bills), "bill to pay", "bills to pay", "/accounts/expenses#topay"],
    [buy.data?.length ?? 0, sum(buy.data), "purchase to buy", "purchases to buy", "/accounts/purchases"],
    [overdue.length, sum(overdue), "fee instalment overdue", "fee instalments overdue", "/accounts/dues"],
  ];
  const due = waiting.filter(([n]) => n > 0);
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

      <section className="card mb-6"><h2 className="font-bold text-navy">Needs you</h2>
        {due.length ? <ul className="mt-2 divide-y divide-line">{due.map(([n, amt, one, many, href]) => (
          <li key={one}><Link href={href} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-brand-600">
            <span><b className="text-navy">{n}</b> {n === 1 ? one : many} <span className="muted">· {paise(amt)}</span></span><span className="text-brand-600">Open</span></Link></li>))}</ul>
          : <p className="muted mt-2 text-sm">Nothing waiting for you. All clear.</p>}
        {!s.gstin ? <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Receipts carry no GST: no GSTIN is set. <Link className="font-semibold underline" href="/accounts/tax#settings">Add it on Tax records</Link></p> : null}
      </section>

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

      <section className="card"><h2 className="mb-3 font-bold text-navy">Spent by category</h2>
        {year.byCategory.length ? <ul className="divide-y divide-line text-sm">{year.byCategory.map(([c, a]) => (
          <li key={c} className="flex justify-between py-2"><span>{c}</span><span className="font-semibold">{paise(a)}</span></li>))}</ul>
          : <p className="muted text-sm">No expenses paid in {fyLabel(fy)} yet. <Link className="underline" href="/accounts/expenses">Record one</Link>.</p>}
      </section>
    </>
  );
}
