import type { Metadata } from "next";
import { requireFinance } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { allRows, monthLabel, nextMonthStart, PAY_METHODS } from "@/lib/accounts";
import { importStatement, matchPayments, unmatchPayment } from "@/app/actions/books";
import { Flash, PageTitle, Stat, paise, when } from "@/components/app/ui";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Reconcile" };
const prev = (m: string) => { const [y, mo] = m.split("-").map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`; };

// Payments received in a month against the bank: tick what reached the bank (or came in a Razorpay settlement), or import the
// statement and let it match; what's left is money recorded but not seen in the bank yet.
export default async function Reconcile({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; month?: string; tab?: string }> }) {
  await requireFinance();
  const sp = await searchParams, today = todayIST();
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month ?? "") && sp.month! <= today.slice(0, 7) ? sp.month! : today.slice(0, 7), tab = sp.tab === "matched" ? "matched" : "open";
  const db = createAdminClient(); // role checked above
  const pays = await allRows((a, b) => db.from("payments").select("id, amount, method, provider, reference, razorpay_payment_id, receipt_no, paid_at, profiles!payments_student_id_fkey(full_name, email)")
    .eq("status", "paid").gte("paid_at", `${month}-01T00:00:00+05:30`).lt("paid_at", `${nextMonthStart(month)}T00:00:00+05:30`).order("paid_at").range(a, b));
  const matches: { payment_id: string; matched_on: string; bank_ref: string | null }[] = [];
  for (let i = 0; i < pays.length; i += 300) {
    const { data } = await db.from("payment_matches").select("payment_id, matched_on, bank_ref").in("payment_id", pays.slice(i, i + 300).map((p) => p.id));
    matches.push(...(data ?? []));
  }
  const m = new Map(matches.map((x) => [x.payment_id, x]));
  const open = pays.filter((p) => !m.has(p.id)), done = pays.filter((p) => m.has(p.id));
  const sum = (r: typeof pays) => r.reduce((a, p) => a + p.amount, 0);
  const how = (p: (typeof pays)[number]) => p.provider === "razorpay" ? `Online${p.method ? ` · ${p.method}` : ""}` : PAY_METHODS[p.method as keyof typeof PAY_METHODS] ?? p.method ?? "-";
  const online = open.filter((p) => p.provider === "razorpay"), cash = open.filter((p) => p.provider !== "razorpay" && p.method === "cash");
  const q = (extra: string) => `?month=${month}${extra}`;
  const mon = <input type="hidden" name="month" value={month} />;
  const Who = ({ p }: { p: (typeof pays)[number] }) => <><p className="font-semibold">{p.profiles?.full_name || p.profiles?.email || "-"}</p><p className="muted text-xs">{p.receipt_no ? `ARKA-${p.receipt_no} · ` : ""}{how(p)}{p.razorpay_payment_id || p.reference ? ` · ${p.razorpay_payment_id || p.reference}` : ""}</p></>;

  return (
    <>
      <PageTitle title="Reconcile" sub="Match the payments we recorded with the bank statement and Razorpay settlements. What's left hasn't been seen in the bank yet." />
      <Flash ok={sp.ok} error={sp.error} />
      <nav className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <a className="btn-ghost !py-1.5" href={`?month=${prev(month)}`}>← {monthLabel(prev(month))}</a>
        <b className="px-2 text-navy">{monthLabel(month)}</b>
        {month < today.slice(0, 7) ? <a className="btn-ghost !py-1.5" href={`?month=${nextMonthStart(month).slice(0, 7)}`}>{monthLabel(nextMonthStart(month).slice(0, 7))} →</a> : null}
      </nav>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label={`Received · ${monthLabel(month)}`} value={paise(sum(pays))} hint={`${pays.length} payment${pays.length === 1 ? "" : "s"}`} />
        <Stat label="Matched with the bank" value={paise(sum(done))} hint={`${done.length} payment${done.length === 1 ? "" : "s"}`} />
        <Stat label="Not matched" value={paise(sum(open))} hint={`${online.length} online · ${cash.length} cash · ${open.length - online.length - cash.length} UPI / bank / other`} />
        <Stat label="Done" value={pays.length ? `${Math.round((done.length / pays.length) * 100)}%` : "-"} />
      </div>

      <details className="card mb-6" open={!done.length && !!open.length}>
        <summary className="cursor-pointer font-bold text-navy">Import a bank statement or Razorpay settlement report</summary>
        <form action={importStatement} className="mt-3 space-y-3 text-sm">{mon}
          <p className="muted">Download it as CSV from net banking (or Razorpay → Settlements → report) and upload it, or paste the lines. Each line is matched by the Razorpay payment id or UTR in it, or by the exact amount within 3 days of the payment when only one payment fits. Payments from the last 6 months are checked.</p>
          <label className="block"><span className="label">CSV file</span><input className="input" type="file" name="file" accept=".csv,text/csv,text/plain" /></label>
          <label className="block"><span className="label">Or paste the lines</span><textarea className="input min-h-28 font-mono text-xs" name="text" placeholder={"24/12/2026,UPI/CR/435678901234/Priya,2500.00\n24/12/2026,pay_P8xYz12345,4050.00"} /></label>
          <button className="btn">Match</button>
        </form>
      </details>

      <nav className="mb-4 flex flex-wrap gap-2 text-sm">{[["open", `Not matched (${open.length})`], ["matched", `Matched (${done.length})`]].map(([k, l]) => (
        <a key={k} href={q(k === "open" ? "" : "&tab=matched")} className={`rounded-full px-3 py-1.5 font-semibold ${k === tab ? "bg-brand text-white" : "bg-white text-navy ring-1 ring-line"}`}>{l}</a>))}</nav>

      {tab === "open" ? (open.length ? <form action={matchPayments} className="card overflow-x-auto p-0">{mon}
        <table className="table"><thead><tr><th><span className="sr-only">Pick</span></th><th>Received</th><th>From</th><th>Amount</th></tr></thead>
          <tbody>{open.map((p) => <tr key={p.id}><td><input type="checkbox" name="payment_id" value={p.id} aria-label={`Matched: ${p.profiles?.full_name ?? "payment"} ${paise(p.amount)}`} className="h-4 w-4" /></td>
            <td className="whitespace-nowrap">{when(p.paid_at)}</td><td><Who p={p} /></td><td className="font-semibold">{paise(p.amount)}</td></tr>)}</tbody></table>
        <div className="flex flex-wrap items-end gap-3 border-t border-line p-4 text-sm">
          <label className="block"><span className="label">Reached the bank on</span><input className="input" type="date" name="matched_on" defaultValue={today} max={today} required /></label>
          <label className="block"><span className="label">Bank reference (optional)</span><input className="input" name="bank_ref" maxLength={200} placeholder="Statement line, settlement id" /></label>
          <button className="btn">Mark the ticked ones matched</button>
        </div>
      </form> : <p className="muted card text-center">{pays.length ? "Everything this month is matched." : `No payments received in ${monthLabel(month)}.`}</p>)
        : done.length ? <div className="card overflow-x-auto p-0"><table className="table"><thead><tr><th>Received</th><th>From</th><th>Amount</th><th>In the bank</th><th></th></tr></thead>
          <tbody>{done.map((p) => { const x = m.get(p.id)!; return <tr key={p.id}><td className="whitespace-nowrap">{when(p.paid_at)}</td><td><Who p={p} /></td><td className="font-semibold">{paise(p.amount)}</td>
            <td><p>{dayLabel(x.matched_on)}</p>{x.bank_ref ? <p className="muted max-w-xs break-all text-xs">{x.bank_ref}</p> : null}</td>
            <td><form action={unmatchPayment}>{mon}<input type="hidden" name="payment_id" value={p.id} /><button className="text-xs underline">Undo</button></form></td></tr>; })}</tbody></table></div>
          : <p className="muted card text-center">Nothing matched in {monthLabel(month)} yet.</p>}
    </>
  );
}
