import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { againUrl, logView, signedInRecently } from "@/lib/sensitive";
import { requireHr } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { finalisePayroll, markPayrollPaid, preparePayroll, removePayroll, reopenPayroll, saveSlip } from "@/app/actions/payroll";
import { monthLabel } from "@/lib/accounts";
import { attendanceMonth, niceDay } from "@/lib/hr";
import { rs, RUN_STATUS } from "@/lib/payroll";
import { Flash, PageTitle, Stat, Status, when, Downloads } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";

export const metadata: Metadata = { title: "Payroll month" };

// One month's payroll: every payslip with the days paid and why, changes on a draft, then final → paid.
export default async function PayrollMonth({ params, searchParams }: { params: Promise<{ month: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireHr();
  const [{ month: ym }, sp] = await Promise.all([params, searchParams]);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) notFound();
  if (!(await signedInRecently())) redirect(againUrl(`/hr/payroll/${ym}`));
  const sb = await createClient(), today = todayIST();
  const { data: run } = await sb.from("payroll_runs").select("*").eq("month", `${ym}-01`).maybeSingle();
  const hidden = <input type="hidden" name="month" value={ym} />;
  const title = `Payroll · ${monthLabel(ym)}`;
  if (!run) return (
    <><p className="mb-2 text-sm"><Link href="/hr/payroll" className="text-brand-600 underline">← Payroll</Link></p><PageTitle title={title} /><Flash ok={sp.ok} error={sp.error} />
      <form action={preparePayroll} className="card max-w-xl space-y-3">{hidden}<p className="text-sm">This month hasn&apos;t been prepared yet.</p><button className="btn" disabled={ym > today.slice(0, 7)}>Prepare payroll</button></form></>);
  await logView("payroll", null, ym);
  const [{ data: slips }, att] = await Promise.all([
    sb.from("payslips").select("*").eq("run_id", run.id),
    run.status === "draft" ? attendanceMonth(ym) : Promise.resolve([]),
  ]);
  const { data: people } = slips?.length ? await sb.from("profiles").select("id, full_name, email, employee_code").in("id", slips.map((s) => s.user_id)) : { data: [] };
  const who = (id: string) => people?.find((p) => p.id === id);
  const rows = (slips ?? []).sort((a, b) => (who(a.user_id)?.full_name ?? "").localeCompare(who(b.user_id)?.full_name ?? ""));
  const sum = (f: (s: (typeof rows)[number]) => number) => rows.reduce((a, s) => a + f(s), 0);
  const ded = (s: (typeof rows)[number]) => s.pf + s.esi + s.pt + s.tds + s.other_deduction;
  const draft = run.status === "draft";
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/hr/payroll" className="text-brand-600 underline">← Payroll</Link></p>
      <PageTitle title={title} sub={<><Status s={RUN_STATUS[run.status][1]} label={RUN_STATUS[run.status][0]} />{run.finalised_at ? ` · final since ${when(run.finalised_at)}` : ""}{run.paid_on ? ` · paid on ${niceDay(run.paid_on)}` : ""}</>}>
        <Downloads href={`/hr/payroll/${ym}/export`} label="Download CSV" />
      </PageTitle>
      <Flash ok={sp.ok} error={sp.error} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="People" value={rows.length} />
        <Stat label="Gross pay" value={rs(sum((s) => s.gross))} />
        <Stat label="Deductions" value={rs(sum(ded))} hint="PF, ESI, PT, TDS, other" />
        <Stat label="Take-home" value={rs(sum((s) => s.net))} hint="to pay into accounts" />
        <Stat label="Cost to company" value={rs(sum((s) => s.gross + s.employer_pf + s.employer_esi))} hint={`incl. employer PF and ESI ${rs(sum((s) => s.employer_pf + s.employer_esi))}`} />
      </div>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        {draft ? <>
          <form action={preparePayroll}>{hidden}<button className="btn-ghost">Work it out again</button></form>
          <form action={finalisePayroll}>{hidden}<Confirm message="Make this payroll final? Everyone sees their payslip on My HR." className="btn">Make final</Confirm></form>
          <form action={removePayroll}>{hidden}<Confirm message="Delete this draft payroll?" className="text-sm text-red-600 underline">Delete draft</Confirm></form>
          <p className="muted w-full text-xs">Working it out again takes days and incentives from attendance and sales again; bonuses, other deductions and notes stay.</p>
        </> : run.status === "final" ? <>
          <form action={markPayrollPaid} className="flex flex-wrap items-end gap-2">{hidden}
            <label className="block"><span className="label">Paid on</span><input className="input" type="date" name="paid_on" required defaultValue={today} min={`${ym}-01`} max={today} /></label>
            <Confirm message="Mark these salaries as paid? This adds a Salaries expense for Accounts and can't be undone." className="btn">Mark as paid</Confirm></form>
          <form action={reopenPayroll}>{hidden}<button className="btn-ghost">Reopen as draft</button></form>
        </> : null}
      </div>

      <section className="card overflow-x-auto">
        <table className="table"><thead><tr><th>Name</th><th>Days paid</th><th>Fixed pay</th><th>Incentive / bonus</th><th>Deductions</th><th>Take-home</th><th></th></tr></thead><tbody>{rows.map((s) => {
          const p = who(s.user_id), a = att.find((x) => x.id === s.user_id), lop = Number(s.lop), before = a?.joined?.startsWith(ym) ? Number(a.joined.slice(8)) - 1 : 0;
          return (
            <tr key={s.id} id={`slip-${s.id}`} className="scroll-mt-6 align-top">
              <td><p className="font-semibold">{p?.full_name || p?.email || "-"}</p><p className="muted text-xs">{p?.employee_code}</p>{s.note ? <p className="text-xs text-slate-600">“{s.note}”</p> : null}</td>
              <td>{s.days - lop} of {s.days}{lop ? <p className="text-xs text-amber-700">{lop} loss of pay{a && (before || a.absent || a.unpaid) ? `: ${[before && `${before} before joining`, a.absent && `${a.absent} absent`, a.unpaid && `${a.unpaid} unpaid leave`].filter(Boolean).join(", ")}` : ""}</p> : null}</td>
              <td>{rs(s.basic + s.hra + s.special)}</td>
              <td>{s.incentive || s.bonus ? <>{s.incentive ? <p>{rs(s.incentive)} incentive</p> : null}{s.bonus ? <p>{rs(s.bonus)} bonus</p> : null}</> : "-"}</td>
              <td>{rs(ded(s))}<p className="text-xs text-slate-500">{[s.pf && `PF ${rs(s.pf)}`, s.esi && `ESI ${rs(s.esi)}`, s.pt && `PT ${rs(s.pt)}`, s.tds && `TDS ${rs(s.tds)}`, s.other_deduction && `other ${rs(s.other_deduction)}`].filter(Boolean).join(" · ")}</p></td>
              <td className="font-semibold">{rs(s.net)}</td>
              <td className="whitespace-nowrap"><Link href={`/payslip/${s.id}`} className="text-sm text-brand-600 underline">Payslip</Link>
                {draft ? <details className="mt-1"><summary className="cursor-pointer text-sm text-brand-600">Change</summary>
                  <form action={saveSlip} className="mt-2 grid w-64 gap-2"><input type="hidden" name="id" value={s.id} />
                    <label className="block"><span className="label">Loss-of-pay days</span><input className="input" type="number" name="lop" min={0} max={s.days} step="0.5" defaultValue={lop} /></label>
                    <label className="block"><span className="label">Incentive (₹)</span><input className="input" type="number" name="incentive" min={0} step="0.01" defaultValue={s.incentive / 100} /></label>
                    <label className="block"><span className="label">Bonus (₹)</span><input className="input" type="number" name="bonus" min={0} step="0.01" defaultValue={s.bonus / 100} /></label>
                    <label className="block"><span className="label">Other deduction (₹)</span><input className="input" type="number" name="other" min={0} step="0.01" defaultValue={s.other_deduction / 100} placeholder="e.g. advance" /></label>
                    <label className="block"><span className="label">Note on the payslip</span><input className="input" name="note" maxLength={200} defaultValue={s.note ?? ""} /></label>
                    <button className="btn">Save</button>
                  </form></details> : null}</td>
            </tr>);
        })}</tbody></table>
        {!rows.length ? <p className="muted text-sm">No payslips. Add salaries on the employees&apos; pages, then work it out again.</p> : null}
      </section>
    </>
  );
}
