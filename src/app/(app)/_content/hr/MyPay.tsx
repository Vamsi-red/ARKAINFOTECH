import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { monthLabel } from "@/lib/accounts";
import { ctc, monthlyGross, rs } from "@/lib/payroll";

// My HR: their salary now and their payslips (once HR makes a month's payroll final).
export default async function MyPay({ me }: { me: string }) {
  const sb = await createClient();
  const [{ data: rows }, { data: slips }] = await Promise.all([
    sb.from("salary_structures").select("*").eq("user_id", me).lte("effective_from", todayIST()).order("effective_from", { ascending: false }).limit(1),
    sb.from("payslips").select("id, month, gross, net").eq("user_id", me).order("month", { ascending: false }).limit(24),
  ]);
  const s = rows?.[0];
  if (!s && !slips?.length) return null;
  return (
    <section id="payslips" className="card mt-6 max-w-3xl scroll-mt-6">
      <h2 className="font-bold text-navy">Salary and payslips</h2>
      {s ? <dl className="mt-3 grid grid-cols-2 gap-3 text-center sm:grid-cols-4">{([["Monthly gross", rs(monthlyGross(s))], ["Basic", rs(s.basic)], ["HRA + special", rs(s.hra + s.special)], ["Yearly CTC", rs(ctc(s))]] as const).map(([k, v]) => (
        <div key={k} className="rounded-xl bg-mist p-3"><dt className="text-xs text-slate-500">{k}</dt><dd className="text-lg font-bold text-navy">{v}</dd></div>))}</dl> : null}
      {slips?.length ? <table className="table mt-4"><thead><tr><th>Month</th><th>Gross</th><th>Take-home</th><th></th></tr></thead><tbody>{slips.map((p) => (
        <tr key={p.id}><td>{monthLabel(p.month.slice(0, 7))}</td><td>{rs(p.gross)}</td><td className="font-semibold">{rs(p.net)}</td><td><Link href={`/payslip/${p.id}`} className="text-sm text-brand-600 underline">View / download</Link></td></tr>))}</tbody></table>
        : <p className="muted mt-3 text-sm">Your payslips show here once HR runs the month&apos;s payroll.</p>}
    </section>
  );
}
