import type { Metadata } from "next";
import Link from "next/link";
import { requireHr } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { preparePayroll } from "@/app/actions/payroll";
import { monthLabel } from "@/lib/accounts";
import { niceDay, STAFF_ROLES } from "@/lib/hr";
import { ctc, monthlyGross, rs, RUN_STATUS } from "@/lib/payroll";
import { Flash, PageTitle, Stat, Status } from "@/components/app/ui";

export const metadata: Metadata = { title: "Payroll" };

// Payroll: the monthly runs, and everyone's salary now (who still needs one before payroll can include them).
export default async function Payroll({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireHr();
  const sp = await searchParams, today = todayIST(), sb = await createClient();
  const [{ data: runs }, { data: staff }, { data: structs }] = await Promise.all([
    sb.from("payroll_runs").select("*").order("month", { ascending: false }).limit(24),
    sb.from("profiles").select("id, full_name, email, employee_code, designation").in("role", [...STAFF_ROLES]).neq("role", "admin").eq("is_demo", false).order("full_name"),
    sb.from("salary_structures").select("*").lte("effective_from", today).order("effective_from", { ascending: false }),
  ]);
  const { data: slips } = runs?.length ? await sb.from("payslips").select("run_id, net, gross, employer_pf, employer_esi").in("run_id", runs.map((r) => r.id)) : { data: [] };
  const now = (id: string) => structs?.find((s) => s.user_id === id);
  const paid = (staff ?? []).filter((p) => now(p.id)), missing = (staff ?? []).filter((p) => !now(p.id));
  const month = (runs ?? []).some((r) => r.month.startsWith(today.slice(0, 7))) ? null : today.slice(0, 7);
  return (
    <>
      <PageTitle title="Payroll" sub="Prepare a month from attendance and sales incentives, check it, make it final (payslips appear on My HR), then mark it paid." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="On payroll" value={paid.length} hint={missing.length ? `${missing.length} without a salary` : "everyone has a salary"} />
        <Stat label="Monthly gross" value={rs(paid.reduce((a, p) => a + monthlyGross(now(p.id)!), 0))} />
        <Stat label="Yearly CTC" value={rs(paid.reduce((a, p) => a + ctc(now(p.id)!), 0))} hint="gross + employer PF and ESI" />
        <Stat label="Last run" value={runs?.[0] ? monthLabel(runs[0].month.slice(0, 7)) : "-"} hint={runs?.[0] ? RUN_STATUS[runs[0].status][0] : "none yet"} />
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <form action={preparePayroll} className="card space-y-3">
          <h2 className="font-bold text-navy">Prepare a month</h2>
          <label className="block"><span className="label">Month</span><input className="input" type="month" name="month" required max={today.slice(0, 7)} defaultValue={month ?? ""} /></label>
          <p className="muted text-xs">Loss-of-pay days come from attendance: days before joining, approved unpaid leave, days absent (no check-in and no leave) and half a day for each half day worked. Salespeople get the month&apos;s incentive unless it was marked paid already. You can change any of it before making it final.</p>
          <button className="btn">Prepare payroll</button>
        </form>
        <section className="card overflow-x-auto">
          <h2 className="font-bold text-navy">Months</h2>
          {runs?.length ? <table className="table mt-2"><thead><tr><th>Month</th><th>Status</th><th>People</th><th>Take-home</th><th>Cost</th></tr></thead><tbody>{runs.map((r) => {
            const mine = (slips ?? []).filter((s) => s.run_id === r.id);
            return <tr key={r.id}><td><Link href={`/hr/payroll/${r.month.slice(0, 7)}`} className="font-semibold text-brand-600 underline">{monthLabel(r.month.slice(0, 7))}</Link></td>
              <td><Status s={RUN_STATUS[r.status][1]} label={RUN_STATUS[r.status][0]} />{r.paid_on ? <p className="text-xs text-slate-500">on {niceDay(r.paid_on)}</p> : null}</td><td>{mine.length}</td>
              <td>{rs(mine.reduce((a, s) => a + s.net, 0))}</td><td>{rs(mine.reduce((a, s) => a + s.gross + s.employer_pf + s.employer_esi, 0))}</td></tr>;
          })}</tbody></table> : <p className="muted mt-2 text-sm">No payroll yet.</p>}
        </section>
      </div>

      <section id="salaries" className="card overflow-x-auto">
        <h2 className="font-bold text-navy">Salaries now</h2>
        <p className="muted text-sm">Set or change a salary on the person&apos;s page. A change from a later date is a raise; the old one stays in their history.</p>
        <table className="table mt-2"><thead><tr><th>Name</th><th>Monthly gross</th><th>Yearly CTC</th><th>Since</th></tr></thead><tbody>
          {missing.map((p) => <tr key={p.id}><td><Link href={`/hr/employees/${p.id}#salary`} className="font-semibold underline">{p.full_name || p.email}</Link><p className="muted text-xs">{[p.employee_code, p.designation].filter(Boolean).join(" · ")}</p></td>
            <td colSpan={3}><Link href={`/hr/employees/${p.id}#salary`} className="text-sm text-amber-700 underline">No salary yet: add one</Link></td></tr>)}
          {paid.map((p) => { const s = now(p.id)!; return <tr key={p.id}><td><Link href={`/hr/employees/${p.id}#salary`} className="font-semibold underline">{p.full_name || p.email}</Link><p className="muted text-xs">{[p.employee_code, p.designation].filter(Boolean).join(" · ")}</p></td>
            <td>{rs(monthlyGross(s))}</td><td>{rs(ctc(s))}</td><td>{niceDay(s.effective_from)}</td></tr>; })}
        </tbody></table>
      </section>
    </>
  );
}
