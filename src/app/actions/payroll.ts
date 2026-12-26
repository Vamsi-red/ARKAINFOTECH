"use server";
// Payroll: salary structures and the monthly payroll run (HR and admins). Amounts are typed in rupees and stored in paise.
// A run is prepared from attendance (unpaid leave and absent days are loss of pay) and sales incentives, checked and adjusted
// as a draft, made final (payslips appear on My HR), then marked paid (one Salaries expense for Accounts).
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { meFor, requireHr, safeNext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { notify } from "@/lib/notify";
import { monthLabel } from "@/lib/accounts";
import { attendanceMonth, isDay, monthEnd, STAFF_ROLES } from "@/lib/hr";
import { periodStats } from "@/lib/sales-team";
import { daysIn, payslip, rs } from "@/lib/payroll";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const isMonth = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const paise = (f: FormData, k: string) => Math.round(Math.min(1e8, Math.max(0, Number(str(f, k)) || 0)) * 100);
const go = (to: string, msg: string, kind: "ok" | "error" = "ok"): never => {
  const [path, hash] = to.split("#");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`);
};
const refresh = () => { for (const p of ["/hr/payroll", "/hr/employees", "/admin/team", "/hr/me", "/sales/me", "/trainer/me", "/manager/me", "/accounts/me", "/placement-cell/me", "/operations/me"]) revalidatePath(p, "layout"); };

/* ---------- salary structures ---------- */
export async function saveSalary(form: FormData) {
  const { user } = await requireHr();
  const id = str(form, "user_id"), base = safeNext(str(form, "back"), "/hr/employees"), back = `${base}?s=salary#salary`, from = str(form, "effective_from");
  if (!isId(id)) go("/hr/employees", "Employee not found.", "error");
  if (!isDay(from)) go(back, "Pick the date this salary starts from.", "error");
  const basic = paise(form, "basic"), hra = paise(form, "hra"), special = paise(form, "special"), tds = paise(form, "tds");
  if (!basic) go(back, "Enter the basic pay.", "error");
  if (tds > basic + hra + special) go(back, "TDS can't be more than the monthly pay.", "error");
  const { data: p } = await createAdminClient().from("profiles").select("id").eq("id", id).in("role", [...STAFF_ROLES]).maybeSingle();
  if (!p) go(back, "Salaries are for team members only.", "error");
  const { error } = await (await createClient()).from("salary_structures").upsert({ user_id: id, effective_from: from, basic, hra, special, tds,
    pf: form.get("pf") === "on", esi: form.get("esi") === "on", pt: form.get("pt") === "on", note: str(form, "note").slice(0, 200) || null, created_by: user.id }, { onConflict: "user_id,effective_from" });
  if (error) go(back, error.message, "error");
  refresh(); go(back, `Salary saved: ${rs(basic + hra + special)} a month from ${from.split("-").reverse().join("-")}.`);
}
export async function removeSalary(form: FormData) {
  await requireHr();
  const base = safeNext(str(form, "back"), "/hr/employees");
  await (await createClient()).from("salary_structures").delete().eq("id", str(form, "id"));
  refresh(); go(`${base}?s=salary#salary`, "Salary row removed.");
}

/* ---------- payroll runs ---------- */
// Payslips for everyone on the team (not admins) with a salary from before the month ended. Loss-of-pay days: days before
// they joined, approved unpaid leave and absent days. The month's sales incentive is added unless it was already paid out.
// Bonuses, other deductions and notes typed on a draft are kept when it's worked out again.
async function build(runId: string, ym: string) {
  const db = createAdminClient(), end = monthEnd(ym), days = daysIn(ym);
  const [att, { data: structs }, { data: old }, sales, { data: paidOut }] = await Promise.all([
    attendanceMonth(ym),
    db.from("salary_structures").select("*").lte("effective_from", end).order("effective_from", { ascending: false }),
    db.from("payslips").select("user_id, bonus, other_deduction, note").eq("run_id", runId),
    periodStats([`${ym}-01`]), // sales months are the 1st of the month
    db.from("incentive_payouts").select("user_id").eq("month", `${ym}-01`),
  ]);
  const rows = att.flatMap((a) => {
    const s = structs?.find((x) => x.user_id === a.id);
    if (!s || (a.joined && a.joined > end)) return [];
    const o = old?.find((x) => x.user_id === a.id);
    const before = a.joined?.startsWith(ym) ? Number(a.joined.slice(8)) - 1 : 0;
    const lop = Math.min(days, before + a.unpaid + a.absent + a.half / 2);
    const incentive = paidOut?.some((p) => p.user_id === a.id) ? 0 : Math.round((sales.find((m) => m.id === a.id)?.incentive ?? 0) / 100) * 100;
    return [{ run_id: runId, user_id: a.id, month: `${ym}-01`, days, lop, note: o?.note ?? null, ...payslip(s, { days, lop, incentive, bonus: o?.bonus ?? 0, other: o?.other_deduction ?? 0 }) }];
  });
  const gone = (old ?? []).map((o) => o.user_id).filter((u) => !rows.some((r) => r.user_id === u));
  if (gone.length) await db.from("payslips").delete().eq("run_id", runId).in("user_id", gone);
  if (rows.length) { const { error } = await db.from("payslips").upsert(rows, { onConflict: "run_id,user_id" }); if (error) throw error; }
  return rows.length;
}
async function runFor(ym: string) {
  const { data } = await createAdminClient().from("payroll_runs").select("*").eq("month", `${ym}-01`).maybeSingle();
  return data;
}

export async function preparePayroll(form: FormData) {
  const { user } = await requireHr();
  const ym = str(form, "month");
  if (!isMonth(ym) || ym > todayIST().slice(0, 7)) go("/hr/payroll", "Pick a month, up to this one.", "error");
  const run = await runFor(ym), here = `/hr/payroll/${ym}`;
  if (run && run.status !== "draft") go(here, "This month's payroll is final. Reopen it first to work it out again.", "error");
  const sb = await createClient();
  const id = run?.id ?? (await sb.from("payroll_runs").insert({ month: `${ym}-01`, created_by: user.id }).select("id").single()).data?.id;
  if (!id) go("/hr/payroll", "Couldn't start the payroll. Try again.", "error");
  const n = await build(id!, ym);
  refresh(); go(here, n ? `Worked out for ${n} ${n === 1 ? "person" : "people"}. Check the days and amounts, then make it final.` : "Nobody has a salary yet: add one on each employee's page.", n ? "ok" : "error");
}

// One payslip on a draft: loss-of-pay days, incentive, bonus, other deduction and a note
export async function saveSlip(form: FormData) {
  await requireHr();
  const id = str(form, "id"), db = createAdminClient();
  const { data: slip } = isId(id) ? await db.from("payslips").select("*, payroll_runs(status)").eq("id", id).maybeSingle() : { data: null };
  if (!slip) go("/hr/payroll", "Payslip not found.", "error");
  const ym = slip!.month.slice(0, 7), back = `/hr/payroll/${ym}#slip-${id}`;
  if (slip!.payroll_runs?.status !== "draft") go(back, "This payroll is final. Reopen it to change a payslip.", "error");
  const lop = Math.round(Math.min(slip!.days, Math.max(0, Number(str(form, "lop")) || 0)) * 2) / 2;
  const { data: s } = await db.from("salary_structures").select("*").eq("user_id", slip!.user_id).lte("effective_from", monthEnd(ym)).order("effective_from", { ascending: false }).limit(1).maybeSingle();
  if (!s) go(back, "Their salary was removed. Work the payroll out again.", "error");
  const p = payslip(s!, { days: slip!.days, lop, incentive: paise(form, "incentive"), bonus: paise(form, "bonus"), other: paise(form, "other") });
  if (p.net < 0) go(back, "The deductions are more than the pay. Lower them.", "error");
  const { error } = await db.from("payslips").update({ lop, ...p, note: str(form, "note").slice(0, 200) || null }).eq("id", id);
  if (error) go(back, error.message, "error");
  refresh(); go(back, `Saved. Take-home ${rs(p.net)}.`);
}

export async function finalisePayroll(form: FormData) {
  const { user } = await requireHr();
  const ym = str(form, "month"), here = `/hr/payroll/${ym}`;
  const run = isMonth(ym) ? await runFor(ym) : null;
  if (!run || run.status !== "draft") go(here, "Only a draft can be made final.", "error");
  const db = createAdminClient();
  const { data: slips } = await db.from("payslips").select("id, user_id, net").eq("run_id", run!.id);
  if (!slips?.length) go(here, "There are no payslips to make final.", "error");
  if (slips!.some((s) => s.net < 0)) go(here, "Someone's deductions are more than their pay. Fix it first.", "error");
  await (await createClient()).from("payroll_runs").update({ status: "final", finalised_at: new Date().toISOString(), finalised_by: user.id }).eq("id", run!.id);
  const { data: people } = await db.from("profiles").select("id, role").in("id", slips!.map((s) => s.user_id));
  await notify(slips!.map((s) => ({ user_id: s.user_id, title: `Your payslip for ${monthLabel(ym)} is ready`, body: `Take-home pay: ${rs(s.net)}.`,
    url: `${meFor(people?.find((p) => p.id === s.user_id)?.role)}#payslips`, key: `payslip:${run!.id}:${s.user_id}` })));
  refresh(); go(here, `Final. ${slips!.length} payslips are on everyone's My HR.`);
}
export async function reopenPayroll(form: FormData) {
  await requireHr();
  const ym = str(form, "month"), run = isMonth(ym) ? await runFor(ym) : null;
  if (!run || run.status !== "final") go(`/hr/payroll/${ym}`, "Only a final payroll that isn't paid yet can be reopened.", "error");
  await (await createClient()).from("payroll_runs").update({ status: "draft", finalised_at: null, finalised_by: null }).eq("id", run!.id);
  refresh(); go(`/hr/payroll/${ym}`, "Reopened as a draft. Payslips are hidden from staff until it's final again.");
}
export async function removePayroll(form: FormData) {
  await requireHr();
  const ym = str(form, "month"), run = isMonth(ym) ? await runFor(ym) : null;
  if (!run || run.status !== "draft") go(`/hr/payroll/${ym}`, "Only a draft can be deleted.", "error");
  await (await createClient()).from("payroll_runs").delete().eq("id", run!.id);
  refresh(); go("/hr/payroll", `Draft payroll for ${monthLabel(ym)} deleted.`);
}

// Paid: records one Salaries expense (the cost to the company: gross pay plus employer PF and ESI) and marks the incentives in it as paid.
export async function markPayrollPaid(form: FormData) {
  const { user } = await requireHr();
  const ym = str(form, "month"), here = `/hr/payroll/${ym}`, on = str(form, "paid_on");
  const run = isMonth(ym) ? await runFor(ym) : null;
  if (!run || run.status !== "final") go(here, "Make the payroll final before marking it paid.", "error");
  if (!isDay(on) || on > todayIST() || on < `${ym}-01`) go(here, "Pick the day the salaries were paid.", "error");
  const db = createAdminClient();
  const { data: slips } = await db.from("payslips").select("user_id, gross, net, pf, esi, pt, tds, incentive, employer_pf, employer_esi").eq("run_id", run!.id);
  const sum = (k: keyof NonNullable<typeof slips>[number]) => (slips ?? []).reduce((a, s) => a + Number(s[k]), 0);
  const cost = sum("gross") + sum("employer_pf") + sum("employer_esi");
  if (cost > 0) {
    const { error } = await db.from("expenses").insert({ spent_on: on, paid_on: on, category: "Salaries", payee: "Staff salaries", status: "paid", paid_via: "bank", amount: cost, created_by: user.id,
      reference: `Payroll ${monthLabel(ym)}`, description: `Salaries for ${monthLabel(ym)}, ${slips!.length} people: take-home ${rs(sum("net"))}; PF, ESI, professional tax and TDS ${rs(sum("pf") + sum("esi") + sum("pt") + sum("tds"))}; employer PF and ESI ${rs(sum("employer_pf") + sum("employer_esi"))}.` });
    if (error) go(here, error.message, "error");
  }
  const paid = (slips ?? []).filter((s) => s.incentive > 0).map((s) => ({ user_id: s.user_id, month: `${ym}-01`, amount: s.incentive, paid_by: user.id }));
  if (paid.length) await db.from("incentive_payouts").upsert(paid, { onConflict: "user_id,month" });
  await (await createClient()).from("payroll_runs").update({ status: "paid", paid_on: on, paid_by: user.id }).eq("id", run!.id);
  for (const p of ["/accounts", "/accounts/expenses", "/admin/finance", "/admin/sales"]) revalidatePath(p);
  refresh(); go(here, `Marked as paid. ${rs(cost)} is recorded as a Salaries expense for Accounts.`);
}
