import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getContent } from "@/lib/content";
import { monthLabel } from "@/lib/accounts";
import { niceDay } from "@/lib/hr";
import { rs } from "@/lib/payroll";
import { againUrl, logView, signedInRecently } from "@/lib/sensitive";
import PrintButton, { BackButton } from "../../receipt/[id]/PrintButton";

export const metadata: Metadata = { title: "Payslip", robots: { index: false } };

// Printable payslip. RLS lets people open their own once the month is final, and HR, admins and Accounts any.
export default async function Payslip({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user } = await getSession();
  if (!user) redirect(`/login?next=/payslip/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { data: s } = await (await createClient()).from("payslips").select("*").eq("id", id).maybeSingle();
  if (!s) notFound();
  if (s.user_id !== user.id) {
    if (!(await signedInRecently())) redirect(againUrl(`/payslip/${id}`));
    await logView("payslip", s.user_id, s.month.slice(0, 7));
  }
  const db = createAdminClient();
  const [{ data: p }, { data: run }, { brand, contact }] = await Promise.all([
    db.from("profiles").select("full_name, email, employee_code, designation, joined_on, department_id").eq("id", s.user_id).maybeSingle(),
    db.from("payroll_runs").select("status, paid_on").eq("id", s.run_id).maybeSingle(),
    getContent(),
  ]);
  const { data: dept } = p?.department_id ? await db.from("departments").select("name").eq("id", p.department_id).maybeSingle() : { data: null };
  const lop = Number(s.lop);
  const earn: [string, number][] = [["Basic", s.basic], ["House rent allowance", s.hra], ["Special allowance", s.special], ["Sales incentive", s.incentive], ["Bonus", s.bonus]];
  const cut: [string, number][] = [["Provident fund (PF)", s.pf], ["ESI", s.esi], ["Professional tax", s.pt], ["Income tax (TDS)", s.tds], ["Other deductions", s.other_deduction]];
  const rows = (xs: [string, number][]) => xs.filter(([k, v]) => v || k === "Basic").map(([k, v]) => <tr key={k}><td>{k}</td><td className="text-right">{rs(v)}</td></tr>);
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 print:py-0">
      <div className="mb-4 flex justify-between print:hidden"><BackButton /><PrintButton /></div>
      <article className="card relative p-8 print:shadow-none print:ring-0">
        {run?.status === "draft" ? <p className="absolute right-8 top-24 rotate-[-8deg] rounded-lg border-2 border-amber-500 px-3 py-1 text-sm font-bold uppercase tracking-widest text-amber-600">Draft</p> : null}
        <header className="flex items-start justify-between border-b border-line pb-6">
          <div><img src="/assets/arka-logo.png" alt="Arka Infotech" className="h-6 w-auto" /><p className="mt-2 text-sm font-semibold">{brand.legal_name}</p>
            <p className="text-xs text-slate-500">{[contact.email, contact.phone, contact.location].filter(Boolean).join(" · ")}</p></div>
          <div className="text-right"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Payslip</p><p className="text-lg font-bold text-navy">{monthLabel(s.month.slice(0, 7))}</p>
            {run?.paid_on ? <p className="text-sm text-slate-500">Paid on {niceDay(run.paid_on)}</p> : null}</div>
        </header>
        <dl className="grid gap-x-6 gap-y-1.5 py-6 text-sm sm:grid-cols-2">{([["Name", p?.full_name || p?.email], ["Employee ID", p?.employee_code], ["Designation", p?.designation], ["Department", dept?.name],
          ["Joined on", p?.joined_on ? niceDay(p.joined_on) : null], ["Days paid", `${s.days - lop} of ${s.days}${lop ? ` (${lop} loss of pay)` : ""}`]] as const).map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 border-b border-line py-1"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium">{v || "-"}</dd></div>))}</dl>
        <div className="grid gap-6 sm:grid-cols-2">
          <table className="table"><thead><tr><th>Earnings</th><th className="text-right">₹</th></tr></thead><tbody>{rows(earn)}<tr><td className="font-semibold">Gross pay</td><td className="text-right font-semibold">{rs(s.gross)}</td></tr></tbody></table>
          <table className="table"><thead><tr><th>Deductions</th><th className="text-right">₹</th></tr></thead><tbody>{rows(cut)}<tr><td className="font-semibold">Total deductions</td><td className="text-right font-semibold">{rs(s.gross - s.net)}</td></tr></tbody></table>
        </div>
        <div className="mt-6 flex items-center justify-between rounded-xl bg-mist px-4 py-3"><span className="font-semibold">Take-home pay</span><span className="text-2xl font-bold text-navy">{rs(s.net)}</span></div>
        {s.employer_pf || s.employer_esi ? <p className="mt-3 text-xs text-slate-500">Paid by the company on top: {[s.employer_pf && `PF ${rs(s.employer_pf)}`, s.employer_esi && `ESI ${rs(s.employer_esi)}`].filter(Boolean).join(", ")}.</p> : null}
        {s.note ? <p className="mt-2 text-sm">Note: {s.note}</p> : null}
        <p className="mt-6 text-xs text-slate-500">This is a computer-generated payslip from {brand.legal_name} and needs no signature. Questions? Ask HR on My HR.</p>
      </article>
    </div>
  );
}
