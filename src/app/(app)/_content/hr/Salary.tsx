import type { ReactNode } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { removeSalary, saveSalary } from "@/app/actions/payroll";
import { todayIST } from "@/lib/enquiry-query";
import { niceDay } from "@/lib/hr";
import { ctc, monthlyGross, rs } from "@/lib/payroll";
import { monthLabel } from "@/lib/accounts";
import Confirm from "@/components/app/Confirm";
import Locked from "@/components/app/Locked";
import { getSession } from "@/lib/auth";
import { logView, signedInRecently } from "@/lib/sensitive";

// Employee page (HR and admins): salary history and a form for a new salary from a date (a raise is a new row), plus their payslips.
export default async function Salary({ userId, back, flash }: { userId: string; back: string; flash: ReactNode }) {
  const own = (await getSession()).user?.id === userId;
  if (!own && !(await signedInRecently())) return <section id="salary" className="card mt-6 max-w-3xl scroll-mt-6"><h2 className="font-bold text-navy">Salary</h2>{flash}<Locked what="their salary and payslips" next={`${back}#salary`} /></section>;
  if (!own) await logView("salary", userId);
  const sb = await createClient(), today = todayIST();
  const [{ data: rows }, { data: slips }] = await Promise.all([
    sb.from("salary_structures").select("*").eq("user_id", userId).order("effective_from", { ascending: false }),
    sb.from("payslips").select("id, month, net, payroll_runs(status)").eq("user_id", userId).order("month", { ascending: false }).limit(12),
  ]);
  const now = (rows ?? []).find((r) => r.effective_from <= today) ?? rows?.[rows.length - 1];
  const r = (p: number | undefined) => (p ? p / 100 : "");
  return (
    <section id="salary" className="card mt-6 max-w-3xl scroll-mt-6">
      <h2 className="font-bold text-navy">Salary</h2>
      {flash ? <div className="mt-3">{flash}</div> : null}
      {rows?.length ? <div className="mt-2 overflow-x-auto"><table className="table"><thead><tr><th>From</th><th>Basic</th><th>HRA</th><th>Special</th><th>Monthly gross</th><th>Yearly CTC</th><th>Deductions</th><th></th></tr></thead><tbody>
        {rows.map((x) => <tr key={x.id}><td>{niceDay(x.effective_from)}{x.id === now?.id ? <span className="ml-1 rounded-full bg-emerald-50 px-1.5 text-xs text-emerald-700">now</span> : null}{x.note ? <p className="text-xs text-slate-500">{x.note}</p> : null}</td>
          <td>{rs(x.basic)}</td><td>{rs(x.hra)}</td><td>{rs(x.special)}</td><td className="font-semibold">{rs(monthlyGross(x))}</td><td>{rs(ctc(x))}</td>
          <td className="text-xs">{[x.pf && "PF", x.esi && "ESI", x.pt && "PT", x.tds && `TDS ${rs(x.tds)}`].filter(Boolean).join(" · ") || "None"}</td>
          <td><form action={removeSalary}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="back" value={back} /><Confirm message="Remove this salary row?" className="text-xs text-red-600 underline">Remove</Confirm></form></td></tr>)}
      </tbody></table></div> : <p className="muted mt-1 text-sm">No salary yet. Payroll leaves them out until there is one.</p>}
      <details className="mt-4 border-t border-line pt-3" open={!rows?.length}>
        <summary className="cursor-pointer text-sm font-semibold text-brand-600">{rows?.length ? "Change the salary (a raise or correction)" : "Add their salary"}</summary>
        <form action={saveSalary} className="mt-3 grid gap-3 sm:grid-cols-3">
          <input type="hidden" name="user_id" value={userId} /><input type="hidden" name="back" value={back} />
          <label className="block"><span className="label">From</span><input className="input" type="date" name="effective_from" required defaultValue={rows?.length ? today : ""} /></label>
          <label className="block"><span className="label">Basic (₹ a month)</span><input className="input" type="number" min={1} step="0.01" name="basic" required defaultValue={r(now?.basic)} /></label>
          <label className="block"><span className="label">HRA (₹ a month)</span><input className="input" type="number" min={0} step="0.01" name="hra" defaultValue={r(now?.hra)} /></label>
          <label className="block"><span className="label">Special allowance (₹)</span><input className="input" type="number" min={0} step="0.01" name="special" defaultValue={r(now?.special)} /></label>
          <label className="block"><span className="label">TDS (₹ a month)</span><input className="input" type="number" min={0} step="0.01" name="tds" defaultValue={r(now?.tds)} /></label>
          <label className="block"><span className="label">Note</span><input className="input" name="note" maxLength={200} placeholder="e.g. Annual raise" /></label>
          <fieldset className="flex flex-wrap gap-4 text-sm sm:col-span-3"><legend className="sr-only">Deductions</legend>
            <label className="flex items-center gap-2"><input type="checkbox" name="pf" defaultChecked={now?.pf ?? true} /> PF (12% of basic up to ₹15,000)</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="esi" defaultChecked={now?.esi ?? true} /> ESI (when gross is ₹21,000 or less)</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="pt" defaultChecked={now?.pt ?? true} /> Professional tax</label>
          </fieldset>
          <div className="sm:col-span-3"><button className="btn">Save salary</button></div>
        </form>
      </details>
      {slips?.length ? <><h3 className="mt-4 text-sm font-semibold text-slate-600">Payslips</h3>
        <ul className="mt-1 flex flex-wrap gap-2 text-sm">{slips.map((p) => <li key={p.id}><Link href={`/payslip/${p.id}`} className="pill bg-mist text-slate-700 hover:text-navy">{monthLabel(p.month.slice(0, 7))} · {rs(p.net)}{p.payroll_runs?.status === "draft" ? " · draft" : ""}</Link></li>)}</ul></> : null}
    </section>
  );
}
