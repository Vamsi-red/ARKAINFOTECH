import type { Metadata } from "next";
import { requireFinance } from "@/lib/auth";
import { todayIST } from "@/lib/enquiry-query";
import { accountsSettings, fyLabel, fyOf, monthLabel, taxYear, type TaxRow } from "@/lib/accounts";
import { Downloads, Flash, PageTitle, Stat, paise } from "@/components/app/ui";
import { saveAccountsSettings } from "@/app/actions/accounts";

export const metadata: Metadata = { title: "Tax records" };
const cell = (n: number) => (n ? paise(n) : "-");

// What the books say for GST returns and payroll filings, month by month in a financial year.
export default async function Tax({ searchParams }: { searchParams: Promise<{ fy?: string; ok?: string; error?: string }> }) {
  await requireFinance();
  const sp = await searchParams, current = fyOf(todayIST()), pick = Number(sp.fy), fy = Number.isInteger(pick) && pick <= current && pick >= current - 5 ? pick : current;
  const [{ rows, total }, acc] = await Promise.all([taxYear(fy), accountsSettings()]);
  const row = (r: TaxRow, strong = false) => (
    <tr key={r.month} className={strong ? "font-bold" : undefined}><td>{r.month === "Total" ? "Total" : monthLabel(r.month)}</td><td className="text-right">{cell(r.feeGst)}{r.feeIgst ? <span className="block text-xs font-normal text-slate-500">IGST {paise(r.feeIgst)}</span> : null}</td><td className="text-right">{cell(r.invoiceGst)}</td>
      <td className="text-right">{r.inputGst ? `−${paise(r.inputGst)}` : "-"}</td><td className={`text-right ${r.gstToPay < 0 ? "text-emerald-700" : ""}`}>{r.gstToPay ? paise(r.gstToPay) : "-"}</td>
      <td className="text-right">{cell(r.tds)}</td><td className="text-right">{cell(r.pf)}</td><td className="text-right">{cell(r.esi)}</td><td className="text-right">{cell(r.pt)}</td></tr>);
  return (
    <>
      <PageTitle title="Tax records" sub={`${fyLabel(fy)}: GST on fees and invoices, GST on what we bought, and what payroll held back. For your accountant's returns; it files nothing.`}>
        <div className="flex flex-wrap items-center gap-2">{[current, current - 1, current - 2].map((y) => <a key={y} href={`?fy=${y}`} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${y === fy ? "bg-brand text-white" : "bg-white text-navy ring-1 ring-line"}`}>{fyLabel(y)}</a>)}
          <Downloads href={`/accounts/export?kind=tax&fy=${fy}`} /></div>
      </PageTitle>
      <Flash ok={sp.ok} error={sp.error} />
      <section id="settings" className={`card mb-6 scroll-mt-6 ${acc.gstin ? "" : "border-l-4 border-amber-400"}`}><h2 className="font-bold text-navy">Receipt details</h2>
        <p className="muted mb-3 text-sm">{acc.gstin ? "Printed on every payment receipt and invoice." : "No GSTIN is set, so receipts and invoices carry no GST. Add it here once you're registered."}</p>
        <form action={saveAccountsSettings} className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
          <label className="block"><span className="label">GSTIN</span><input className="input uppercase" name="gstin" defaultValue={acc.gstin} maxLength={15} placeholder="36ABCDE1234F1Z5" /></label>
          <label className="block"><span className="label">SAC code</span><input className="input" name="sac" defaultValue={acc.sac} inputMode="numeric" maxLength={8} placeholder="999293" /></label>
          <button className="btn">Save</button>
        </form>
      </section>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="GST to pay (year)" value={paise(total.gstToPay)} hint={`${paise(total.feeGst + total.invoiceGst)} out − ${paise(total.inputGst)} in`} />
        <Stat label="TDS from salaries" value={paise(total.tds)} hint="deducted, to deposit" />
        <Stat label="PF" value={paise(total.pf)} hint="employee + employer" />
        <Stat label="ESI and professional tax" value={paise(total.esi + total.pt)} hint={`ESI ${paise(total.esi)} · PT ${paise(total.pt)}`} />
      </div>
      <section className="card overflow-x-auto p-0">
        <table className="table min-w-[860px]"><thead><tr><th>Month</th><th className="text-right">GST on fees</th><th className="text-right">GST on invoices</th><th className="text-right">GST on purchases</th><th className="text-right">GST to pay</th>
          <th className="text-right">TDS (salaries)</th><th className="text-right">PF</th><th className="text-right">ESI</th><th className="text-right">Prof. tax</th></tr></thead>
          <tbody>{rows.map((r) => row(r))}{row(total, true)}</tbody></table>
      </section>
      <p className="muted mt-3 text-xs">GST on fees counts by payment date, with the IGST part for students in another state (from their profile when they paid); on invoices by invoice date (cancelled ones left out); on purchases from the GST typed on paid expenses. Payroll figures come from months made final or paid in HR → Payroll. A negative GST to pay is credit carried forward.</p>
    </>
  );
}
