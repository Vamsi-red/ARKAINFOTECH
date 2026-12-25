import "server-only";
import { createAdminClient } from "./supabase/admin";

export const EXPENSE_CATEGORIES = ["Salaries", "Trainer payments", "Rent", "Marketing", "Software & tools", "Utilities & internet", "Office supplies",
  "Equipment", "Travel", "Food & refreshments", "Taxes & fees", "Sales incentives", "Other"] as const;
export const PAY_METHODS = { cash: "Cash", upi: "UPI", bank: "Bank transfer", card: "Card", other: "Other" } as const;
export const REFUND_METHODS = { razorpay: "Razorpay", upi: "UPI", bank: "Bank transfer", cash: "Cash", other: "Other" } as const;
// [label, Status tone]
export const EXPENSE_STATUS: Record<string, [string, string]> = { submitted: ["Waiting for approval", "new"], approved: ["To pay", "created"], paid: ["Paid", "paid"], rejected: ["Rejected", "failed"] };
export const REFUND_STATUS: Record<string, [string, string]> = { requested: ["Asked by the student", "created"], pending: ["To pay out", "created"], paid: ["Paid", "paid"], cancelled: ["Cancelled", "closed"], declined: ["Declined", "closed"] };

import { fyMonths } from "./periods";
import { has, roleOrAdmin } from "@/lib/roles";
export { fyLabel, fyMonths, fyOf } from "./periods";
export const monthLabel = (ym: string) => new Date(`${ym}-15T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
export const nextMonthStart = (ym: string) => { const [y, m] = ym.split("-").map(Number); return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`; };
const istMonth = (ts: string) => new Date(Date.parse(ts) + 330 * 60_000).toISOString().slice(0, 7);

// PostgREST returns at most 1000 rows a request: page through for a year's totals.
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null }>) {
  const out: T[] = [];
  for (let i = 0; ; i += 1000) {
    const { data } = await page(i, i + 999);
    out.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) return out;
  }
}

export type MonthRow = { month: string; collected: number; gst: number; refunds: number; expenses: number; expenseGst: number; salaries: number; net: number };
// Money in and out by month, counted when it was paid (cash basis): student payments and paid invoices, refunds paid out, expenses paid.
export async function financeYear(fy: number) {
  const db = createAdminClient();
  const from = `${fy}-04-01`, to = `${fy + 1}-04-01`;
  const [pays, refs, exps, invs] = await Promise.all([
    allRows((a, b) => db.from("payments").select("amount, gst_amount, paid_at").in("status", ["paid", "refunded"]).gte("paid_at", `${from}T00:00:00+05:30`).lt("paid_at", `${to}T00:00:00+05:30`).order("id").range(a, b)),
    allRows((a, b) => db.from("refunds").select("amount, paid_on").eq("status", "paid").gte("paid_on", from).lt("paid_on", to).order("id").range(a, b)),
    allRows((a, b) => db.from("expenses").select("amount, gst_amount, paid_on, category").eq("status", "paid").gte("paid_on", from).lt("paid_on", to).order("id").range(a, b)),
    allRows((a, b) => db.from("invoices").select("total, cgst, sgst, igst, paid_on").eq("status", "paid").gte("paid_on", from).lt("paid_on", to).order("id").range(a, b)),
  ]);
  const rows: MonthRow[] = fyMonths(fy).map((month) => ({ month, collected: 0, gst: 0, refunds: 0, expenses: 0, expenseGst: 0, salaries: 0, net: 0 }));
  const at = (ym: string) => rows.find((r) => r.month === ym);
  for (const p of pays) { const r = p.paid_at ? at(istMonth(p.paid_at)) : undefined; if (r) { r.collected += p.amount; r.gst += p.gst_amount; } }
  for (const i of invs) { const r = i.paid_on ? at(i.paid_on.slice(0, 7)) : undefined; if (r) { r.collected += i.total; r.gst += i.cgst + i.sgst + i.igst; } }
  for (const f of refs) { const r = f.paid_on ? at(f.paid_on.slice(0, 7)) : undefined; if (r) r.refunds += f.amount; }
  const byCategory: Record<string, number> = {};
  for (const e of exps) {
    const r = e.paid_on ? at(e.paid_on.slice(0, 7)) : undefined;
    if (!r) continue;
    r.expenses += e.amount; r.expenseGst += e.gst_amount;
    if (e.category === "Salaries") r.salaries += e.amount;
    byCategory[e.category] = (byCategory[e.category] ?? 0) + e.amount;
  }
  for (const r of rows) r.net = r.collected - r.refunds - r.expenses;
  const total = rows.reduce((t, r) => ({ ...t, collected: t.collected + r.collected, gst: t.gst + r.gst, refunds: t.refunds + r.refunds, expenses: t.expenses + r.expenses,
    expenseGst: t.expenseGst + r.expenseGst, salaries: t.salaries + r.salaries, net: t.net + r.net }), { month: "Total", collected: 0, gst: 0, refunds: 0, expenses: 0, expenseGst: 0, salaries: 0, net: 0 });
  return { rows, total, byCategory: Object.entries(byCategory).sort((a, b) => b[1] - a[1]) };
}

// GSTIN and SAC code printed on receipts
export async function accountsSettings() {
  const { data } = await createAdminClient().from("admin_settings").select("value").eq("key", "accounts").maybeSingle();
  const v = (data?.value ?? {}) as Record<string, unknown>;
  return { gstin: typeof v.gstin === "string" ? v.gstin : "", sac: typeof v.sac === "string" ? v.sac : "" };
}

// The Accounts team, or the admins if there's no one in Accounts yet
export async function financePeople() {
  const { data } = await createAdminClient().from("profiles").select("id, email, role, extra_roles").or(roleOrAdmin("accounts")).eq("is_demo", false);
  const acc = (data ?? []).filter((p) => has(p, "accounts"));
  return acc.length ? acc : (data ?? []).filter((p) => p.role === "admin");
}

// Refunded so far on a payment (paid refunds) and what's still open (pending)
export async function refundedOn(paymentId: string) {
  const { data } = await createAdminClient().from("refunds").select("amount, status").eq("payment_id", paymentId).neq("status", "cancelled");
  const sum = (s: string) => (data ?? []).filter((r) => r.status === s).reduce((a, r) => a + r.amount, 0);
  return { paid: sum("paid"), pending: sum("pending") };
}

export type TaxRow = { month: string; feeGst: number; feeIgst: number; invoiceGst: number; inputGst: number; gstToPay: number; tds: number; pf: number; esi: number; pt: number };
// Tax records by month: GST on student fees (by payment date) and on invoices (by invoice date, not cancelled), GST on expenses
// (input), and what payroll deducted or owes for the month (finalised or paid runs): TDS, PF and ESI (employee + employer), professional tax.
export async function taxYear(fy: number) {
  const db = createAdminClient(), from = `${fy}-04-01`, to = `${fy + 1}-04-01`;
  const [pays, invs, exps, slips, acc] = await Promise.all([
    allRows((a, b) => db.from("payments").select("gst_amount, paid_at, supply_state").in("status", ["paid", "refunded"]).gt("gst_amount", 0).gte("paid_at", `${from}T00:00:00+05:30`).lt("paid_at", `${to}T00:00:00+05:30`).order("id").range(a, b)),
    allRows((a, b) => db.from("invoices").select("cgst, sgst, igst, invoice_date").neq("status", "cancelled").gte("invoice_date", from).lt("invoice_date", to).order("id").range(a, b)),
    allRows((a, b) => db.from("expenses").select("gst_amount, paid_on").eq("status", "paid").gt("gst_amount", 0).gte("paid_on", from).lt("paid_on", to).order("id").range(a, b)),
    allRows((a, b) => db.from("payslips").select("month, tds, pf, employer_pf, esi, employer_esi, pt, payroll_runs!inner(status)").in("payroll_runs.status", ["final", "paid"]).gte("month", from).lt("month", to).order("id").range(a, b)),
    accountsSettings(),
  ]);
  const ours = acc.gstin.slice(0, 2); // fees from students in another state (kept on the payment) are IGST
  const rows: TaxRow[] = fyMonths(fy).map((month) => ({ month, feeGst: 0, feeIgst: 0, invoiceGst: 0, inputGst: 0, gstToPay: 0, tds: 0, pf: 0, esi: 0, pt: 0 }));
  const at = (ym: string) => rows.find((r) => r.month === ym);
  for (const p of pays) { const r = p.paid_at ? at(istMonth(p.paid_at)) : undefined; if (r) { r.feeGst += p.gst_amount; if (p.supply_state && ours && p.supply_state !== ours) r.feeIgst += p.gst_amount; } }
  for (const i of invs) { const r = at(i.invoice_date.slice(0, 7)); if (r) r.invoiceGst += i.cgst + i.sgst + i.igst; }
  for (const e of exps) { const r = e.paid_on ? at(e.paid_on.slice(0, 7)) : undefined; if (r) r.inputGst += e.gst_amount; }
  for (const s of slips) { const r = at(s.month.slice(0, 7)); if (r) { r.tds += s.tds; r.pf += s.pf + s.employer_pf; r.esi += s.esi + s.employer_esi; r.pt += s.pt; } }
  for (const r of rows) r.gstToPay = r.feeGst + r.invoiceGst - r.inputGst;
  const total = rows.reduce<TaxRow>((t, r) => ({ month: "Total", feeGst: t.feeGst + r.feeGst, feeIgst: t.feeIgst + r.feeIgst, invoiceGst: t.invoiceGst + r.invoiceGst, inputGst: t.inputGst + r.inputGst, gstToPay: t.gstToPay + r.gstToPay,
    tds: t.tds + r.tds, pf: t.pf + r.pf, esi: t.esi + r.esi, pt: t.pt + r.pt }), { month: "Total", feeGst: 0, feeIgst: 0, invoiceGst: 0, inputGst: 0, gstToPay: 0, tds: 0, pf: 0, esi: 0, pt: 0 });
  return { rows, total };
}
