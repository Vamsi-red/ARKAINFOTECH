"use server";
import { approvalLimits, overLimit } from "@/lib/rules";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { meFor, requireFinance, requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { EXPENSE_CATEGORIES, PAY_METHODS, REFUND_METHODS, accountsSettings, financePeople, fyOf, monthLabel, refundedOn } from "@/lib/accounts";
import { GST_RATES, STATES, invoiceNo, invoiceTotals, readItems } from "@/lib/invoices";
import { periodStats } from "@/lib/sales-team";
import { sendEmail, siteUrl } from "@/lib/email";
import { tell } from "@/lib/notify";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const go = (to: string, msg: string, kind: "ok" | "error" = "ok"): never => {
  const [path, hash] = to.split("#");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`);
};
const rupees = (f: FormData, k: string) => { const n = Number(str(f, k).replace(/[₹,\s]/g, "")); return str(f, k) && Number.isFinite(n) ? Math.round(n * 100) : NaN; };
const rs = (p: number) => "₹" + (p / 100).toLocaleString("en-IN");
const refresh = () => { for (const p of ["/accounts", "/accounts/expenses", "/accounts/refunds", "/accounts/payments", "/admin/payments", "/portal/payments"]) revalidatePath(p); };
const EXP = "/accounts/expenses";

// The fields an expense and a claim share. The id comes with the form, so a bill can be uploaded before saving.
function expenseInput(f: FormData, back: string) {
  const id = str(f, "id"), spent_on = str(f, "spent_on"), category = str(f, "category"), description = str(f, "description").slice(0, 300);
  const amount = rupees(f, "amount"), gst = str(f, "gst") ? rupees(f, "gst") : 0, bill = str(f, "bill_path");
  if (!isId(id)) go(back, "Something went wrong. Reload the page and try again.", "error");
  if (!isDay(spent_on) || spent_on > todayIST()) go(back, "Pick the date it was spent (not a future date).", "error");
  if (!(EXPENSE_CATEGORIES as readonly string[]).includes(category)) go(back, "Pick a category.", "error");
  if (!description) go(back, "Say what it was for.", "error");
  if (!(amount > 0) || amount > 1e10) go(back, "Enter the amount.", "error");
  if (!(gst >= 0) || gst > amount) go(back, "The GST can't be more than the amount.", "error");
  if (bill && !new RegExp(`^expenses/${id}/[^/]+$`).test(bill)) go(back, "That file doesn't belong to this expense. Upload it again.", "error");
  return { id, spent_on, category, description, amount, gst_amount: gst, bill_path: bill || null, payee: str(f, "payee").slice(0, 120) || null };
}
const saved = (error: { code?: string; message: string } | null, back: string) => {
  if (error) go(back, error.code === "23505" ? "Already saved." : error.message, "error");
};

/* ---------- Accounts: record an expense (paid, or a bill still to pay) ---------- */
// From the Expenses page, or a vendor's page (vendor_id set: the vendor is the payee, and it goes back there).
export async function saveExpense(form: FormData) {
  const { user } = await requireFinance();
  const vendorId = str(form, "vendor_id"), back = isId(vendorId) && str(form, "back") === `/accounts/vendors/${vendorId}` ? `/accounts/vendors/${vendorId}` : EXP;
  const v = expenseInput(form, back);
  const paid = str(form, "status") !== "approved", via = str(form, "paid_via");
  if (paid && !(via in PAY_METHODS)) go(back, "Pick how it was paid.", "error");
  const db = createAdminClient();
  const { data: vendor } = isId(vendorId) ? await db.from("vendors").select("id, name").eq("id", vendorId).maybeSingle() : { data: null };
  if (isId(vendorId) && !vendor) go(back, "That vendor isn't there any more.", "error");
  const { error } = await db.from("expenses").insert({
    ...v, payee: vendor?.name ?? v.payee, vendor_id: vendor?.id ?? null, status: paid ? "paid" : "approved", paid_via: paid ? via : null, paid_on: paid ? v.spent_on : null,
    reference: paid ? str(form, "reference").slice(0, 120) || null : null, created_by: user.id, decided_by: user.id, decided_at: new Date().toISOString(),
  });
  saved(error, back);
  refresh(); if (vendor) revalidatePath(back);
  go(back, paid ? `Expense of ${rs(v.amount)} recorded.` : `Bill of ${rs(v.amount)} added to “To pay”.`);
}

export async function deleteExpense(form: FormData) {
  await requireFinance();
  const id = str(form, "id");
  if (!isId(id)) go(EXP, "Nothing to delete.", "error");
  const db = createAdminClient();
  // claims are rejected, not deleted, so the person sees what happened
  const { data } = await db.from("expenses").delete().eq("id", id).is("claimed_by", null).select("bill_path").maybeSingle();
  if (data?.bill_path) await db.storage.from("accounts-files").remove([data.bill_path]);
  refresh();
  go(EXP, data ? "Expense deleted." : "Nothing deleted. Reject a claim instead.");
}

/* ---------- a team member claims money back (from My HR) ---------- */
export async function claimExpense(form: FormData) {
  const { user, profile } = await requireStaff();
  const back = `${meFor(profile.role)}?claim=1#claims`; // the message shows in the claims section
  const v = expenseInput(form, back);
  if (!v.bill_path) go(back, "Attach the bill or receipt.", "error");
  const { error } = await createAdminClient().from("expenses").insert({ ...v, payee: profile.full_name || profile.email, status: "submitted", claimed_by: user.id, created_by: user.id });
  saved(error, back);
  const who = profile.full_name || profile.email || "A team member";
  const lim = await approvalLimits(), over = lim.expense > 0 && v.amount > lim.expense; // over the limit: an admin approves (Admin → Rules)
  let to: { id: string; email: string | null }[] = over ? [] : (await financePeople()).filter((p) => p.id !== user.id);
  // over the limit, or the only Accounts person can't approve their own claim: tell the admins
  if (!to.length) to = ((await createAdminClient().from("profiles").select("id, email, role").eq("role", "admin").eq("is_demo", false)).data ?? []).filter((p) => p.id !== user.id);
  await tell(to, `Expense claim from ${who}: ${rs(v.amount)}`,
    [`${v.category}: ${v.description}`, `Spent on ${v.spent_on}.`], { label: "Review the claim", url: `${siteUrl()}${EXP}#claims` });
  refresh(); revalidatePath(meFor(profile.role));
  go(back, over ? `Claim sent. It's over ${rs(lim.expense)}, so an admin approves it.` : "Claim sent to Accounts.");
}

export async function withdrawClaim(form: FormData) {
  const { user, profile } = await requireStaff();
  const back = `${meFor(profile.role)}?claim=1#claims`; // the message shows in the claims section
  const db = createAdminClient();
  const { data } = await db.from("expenses").delete().eq("id", str(form, "id")).eq("claimed_by", user.id).eq("status", "submitted").select("bill_path").maybeSingle();
  if (data?.bill_path) await db.storage.from("accounts-files").remove([data.bill_path]);
  refresh();
  go(back, data ? "Claim withdrawn." : "It was already decided, so it can't be withdrawn.");
}

/* ---------- Accounts: approve or reject a claim, then pay it ---------- */
export async function decideExpense(form: FormData) {
  const { user, isAdmin } = await requireFinance();
  const id = str(form, "id"), approve = str(form, "decision") === "approve", note = str(form, "note").slice(0, 300) || null;
  const back = `${EXP}#claims`;
  if (!isId(id)) go(back, "Nothing to decide.", "error");
  const db = createAdminClient();
  const { data: e } = await db.from("expenses").select("*").eq("id", id).eq("status", "submitted").maybeSingle();
  if (!e) go(back, "Already decided.");
  if (e!.claimed_by === user.id && !isAdmin) go(back, "Someone else has to approve your own claim.", "error");
  const lim = await approvalLimits();
  if (approve && overLimit(lim, "expense", e!.amount, isAdmin)) go(back, `It's over the ${rs(lim.expense)} limit: an admin approves this one.`, "error");
  if (!approve && !note) go(back, "Say why it's rejected.", "error");
  await db.from("expenses").update({ status: approve ? "approved" : "rejected", note, decided_by: user.id, decided_at: new Date().toISOString() }).eq("id", id).eq("status", "submitted");
  const { data: p } = e!.claimed_by ? await db.from("profiles").select("id, email, role").eq("id", e!.claimed_by).maybeSingle() : { data: null };
  if (p) await tell(p, approve ? `Your expense claim of ${rs(e!.amount)} was approved` : `Your expense claim of ${rs(e!.amount)} was rejected`,
    [`${e!.category}: ${e!.description}`, approve ? "Accounts will pay it back soon." : `Reason: ${note}`], { label: "See your claims", url: `${siteUrl()}${meFor(p.role)}#claims` });
  refresh();
  go(back, approve ? "Approved. It's now under “To pay”." : "Claim rejected.");
}

export async function payExpense(form: FormData) {
  const { user } = await requireFinance();
  const id = str(form, "id"), via = str(form, "paid_via"), on = str(form, "paid_on") || todayIST(), back = `${EXP}#topay`;
  if (!isId(id)) go(back, "Nothing to pay.", "error");
  if (!(via in PAY_METHODS)) go(back, "Pick how it was paid.", "error");
  if (!isDay(on) || on > todayIST()) go(back, "Pick the day it was paid (not a future date).", "error");
  const db = createAdminClient();
  const { data: e } = await db.from("expenses").update({ status: "paid", paid_via: via, paid_on: on, reference: str(form, "reference").slice(0, 120) || null, decided_by: user.id })
    .eq("id", id).eq("status", "approved").select("*").maybeSingle();
  if (!e) go(back, "Already paid.");
  const { data: p } = e!.claimed_by ? await db.from("profiles").select("id, email, role").eq("id", e!.claimed_by).maybeSingle() : { data: null };
  if (p) await tell(p, `Your expense claim of ${rs(e!.amount)} was paid`, [`${e!.category}: ${e!.description}`, `Paid by ${PAY_METHODS[via as keyof typeof PAY_METHODS]} on ${on}.`],
    { label: "See your claims", url: `${siteUrl()}${meFor(p.role)}#claims` });
  refresh();
  go(back, `Marked as paid: ${rs(e!.amount)}.`);
}

/* ---------- refunds: start one against a payment, then pay it out ---------- */
export async function requestRefund(form: FormData) {
  const { user, profile } = await requireFinance();
  const pid = str(form, "payment_id"), amount = rupees(form, "amount"), reason = str(form, "reason").slice(0, 500);
  const back = `/accounts/refunds?payment=${pid}`;
  if (!isId(pid)) go("/accounts/refunds", "Pick a payment first.", "error");
  const db = createAdminClient();
  const { data: p } = await db.from("payments").select("id, amount, status, receipt_no, profiles!payments_student_id_fkey(full_name)").eq("id", pid).maybeSingle();
  if (!p || p.status !== "paid") go(back, "Only a paid payment can be refunded.", "error");
  const done = await refundedOn(pid), left = p!.amount - done.paid - done.pending;
  if (!(amount > 0)) go(back, "Enter the amount to refund.", "error");
  if (amount > left) go(back, `At most ${rs(left)} can still be refunded on this payment.`, "error");
  if (!reason) go(back, "Say why it's refunded.", "error");
  const { error } = await db.from("refunds").insert({ payment_id: pid, amount, reason, requested_by: user.id });
  saved(error, back);
  const lim = await approvalLimits(), over = lim.refund > 0 && amount > lim.refund; // over the limit: an admin marks it paid (Admin → Rules)
  const others = (over ? (await db.from("profiles").select("id, email, role").eq("role", "admin").eq("is_demo", false)).data ?? [] : await financePeople()).filter((x) => x.id !== user.id);
  if (others.length) await tell(others, `Refund to pay: ${rs(amount)} to ${p!.profiles?.full_name || "a student"}`,
    [`Receipt ARKA-${p!.receipt_no}. Reason: ${reason}`, `Added by ${profile.full_name || profile.email}.`, ...(over ? [`It's over the ${rs(lim.refund)} limit, so an admin marks it paid.`] : [])], { label: "Open refunds", url: `${siteUrl()}/accounts/refunds` });
  refresh();
  go("/accounts/refunds", `Refund of ${rs(amount)} added. Mark it paid once the money is sent.`);
}

export async function payRefund(form: FormData) {
  const { user, isAdmin } = await requireFinance();
  const id = str(form, "id"), method = str(form, "method"), on = str(form, "paid_on") || todayIST(), ref = str(form, "reference").slice(0, 120) || null;
  const back = "/accounts/refunds";
  if (!isId(id)) go(back, "Nothing to pay.", "error");
  if (!(method in REFUND_METHODS)) go(back, "Pick how the money was sent.", "error");
  if (!isDay(on) || on > todayIST()) go(back, "Pick the day it was sent (not a future date).", "error");
  const db = createAdminClient(), lim = await approvalLimits();
  const { data: pre } = await db.from("refunds").select("amount").eq("id", id).maybeSingle();
  if (pre && overLimit(lim, "refund", pre.amount, isAdmin)) go(back, `It's over the ${rs(lim.refund)} limit: an admin marks this one paid.`, "error");
  const { data: r } = await db.from("refunds").update({ status: "paid", method, reference: ref, paid_on: on, decided_by: user.id, decided_at: new Date().toISOString() })
    .eq("id", id).eq("status", "pending").select("*").maybeSingle();
  if (!r) go(back, "Already handled.");
  const { data: p } = await db.from("payments").select("id, amount, receipt_no, student_id, course_id, course_ids, renewal, profiles!payments_student_id_fkey(full_name, email)").eq("id", r!.payment_id).single();
  // everything on the payment has come back: mark the payment refunded, and (unless unticked) end the course access it paid
  // for, where no other paid payment still covers that course (an instalment refunded on its own leaves access alone)
  const ended: string[] = [];
  if (p && (await refundedOn(p.id)).paid >= p.amount) {
    await db.from("payments").update({ status: "refunded" }).eq("id", p.id).eq("status", "paid");
    for (const c of form.get("end_access") === "on" && !p.renewal ? (p.course_ids?.length ? p.course_ids : [p.course_id]) : []) {
      const { data: other } = await db.from("payments").select("id").eq("student_id", p.student_id).eq("status", "paid").neq("id", p.id).or(`course_id.eq.${c},course_ids.cs.{${c}}`).limit(1);
      if (other?.length) continue;
      const { data: gone } = await db.from("enrolments").update({ status: "revoked" }).eq("student_id", p.student_id).eq("course_id", c).eq("status", "active").select("courses(title)");
      ended.push(...(gone ?? []).map((g) => g.courses?.title ?? "the course"));
    }
  }
  if (p?.profiles?.email) await sendEmail(p.profiles.email, `Refund of ${rs(r!.amount)} sent`, [
    `Hi ${p.profiles.full_name || "there"},`, `We've sent you a refund of ${rs(r!.amount)} against receipt ARKA-${p.receipt_no}, by ${REFUND_METHODS[method as keyof typeof REFUND_METHODS]} on ${on}.${ref ? ` Reference: ${ref}.` : ""}`,
    ...(ended.length ? [`As the payment is fully refunded, your access to ${ended.join(", ")} has ended.`] : []),
    "Depending on your bank it can take a few working days to show up. Reply to this email if you have any questions.",
  ]);
  refresh(); revalidatePath("/admin", "layout");
  go(back, `Refund of ${rs(r!.amount)} marked as sent. The student has been emailed.${ended.length ? ` Their access to ${ended.join(", ")} has ended (an admin can give it back on the student's page).` : ""}`);
}

export async function cancelRefund(form: FormData) {
  const { user } = await requireFinance();
  const { data } = await createAdminClient().from("refunds").update({ status: "cancelled", decided_by: user.id, decided_at: new Date().toISOString() })
    .eq("id", str(form, "id")).eq("status", "pending").select("id").maybeSingle();
  refresh();
  go("/accounts/refunds", data ? "Refund cancelled." : "Already handled.");
}

// A student's refund request: accept it (it becomes a refund to pay out, asked for by whoever accepted; the amount can be lowered) or decline it with a reason.
export async function decideRefundRequest(form: FormData) {
  const { user, profile } = await requireFinance();
  const id = str(form, "id"), accept = str(form, "decision") === "accept", back = "/accounts/refunds#requests";
  const db = createAdminClient();
  const { data: r } = isId(id) ? await db.from("refunds").select("id, amount, payment_id, reason, status").eq("id", id).maybeSingle() : { data: null };
  if (!r || r.status !== "requested") go(back, "Already handled.");
  const { data: p } = await db.from("payments").select("id, amount, receipt_no, student_id, profiles!payments_student_id_fkey(id, full_name, email)").eq("id", r!.payment_id).single();
  const student = p?.profiles ? { id: p.profiles.id, email: p.profiles.email } : null, hi = `Hi ${p?.profiles?.full_name?.split(" ")[0] || "there"},`;
  if (accept) {
    const done = await refundedOn(r!.payment_id), left = p!.amount - done.paid - done.pending;
    const amount = str(form, "amount") ? rupees(form, "amount") : r!.amount;
    if (!(amount > 0) || amount > left) go(back, `Enter an amount up to ${rs(left)}.`, "error");
    const { data: ok } = await db.from("refunds").update({ status: "pending", amount, requested_by: user.id }).eq("id", id).eq("status", "requested").select("id").maybeSingle();
    if (!ok) go(back, "Already handled.");
    if (student) await tell(student, `Refund approved: ${rs(amount)}`, [hi, `Your refund request on receipt ARKA-${p!.receipt_no} was approved. We'll send ${rs(amount)} and email you once it's on its way.`], { label: "See your payments", url: `${siteUrl()}/portal/payments` });
    refresh(); go("/accounts/refunds", `Accepted. ${rs(amount)} is now in "To pay out"; mark it paid once the money is sent.`);
  }
  const why = str(form, "reason").slice(0, 500);
  if (!why) go(back, "Say why it's declined: the student sees it.", "error");
  await db.from("refunds").update({ status: "declined", decline_reason: why, decided_by: user.id, decided_at: new Date().toISOString() }).eq("id", id).eq("status", "requested");
  if (student) await tell(student, "Your refund request", [hi, `We couldn't approve your refund request on receipt ARKA-${p!.receipt_no}.`, `Reason: ${why}`, `Questions? Reply from Help & support. (${profile.full_name || "Accounts"})`], { label: "See your payments", url: `${siteUrl()}/portal/payments` });
  refresh(); go(back, "Declined. The student has been told why.");
}

/* ---------- receipt details ---------- */
export async function saveAccountsSettings(form: FormData) {
  await requireFinance();
  const gstin = str(form, "gstin").toUpperCase(), sac = str(form, "sac"), back = "/accounts/tax#settings";
  if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) go(back, "That GSTIN doesn't look right: it's 15 characters, like 36ABCDE1234F1Z5.", "error");
  if (sac && !/^\d{4,8}$/.test(sac)) go(back, "The SAC code is 4 to 8 digits.", "error");
  const { error } = await createAdminClient().from("admin_settings").upsert({ key: "accounts", value: { gstin, sac } });
  if (error) go(back, error.message, "error");
  revalidatePath("/accounts", "layout");
  go(back, "Saved. Receipts now show these details.");
}

/* ---------- invoices to customers who aren't students ---------- */
// Numbered per financial year with no gaps reused: the next free number is taken, and a clash with someone saving at the same moment is retried.
export async function createInvoice(form: FormData) {
  const { user } = await requireFinance();
  const back = "/accounts/invoices?new=1#new", name = str(form, "customer_name").slice(0, 160), gstin = str(form, "customer_gstin").toUpperCase().replace(/\s/g, "");
  const date = str(form, "invoice_date"), due = str(form, "due_date"), rate = Number(str(form, "gst_rate"));
  let state = str(form, "customer_state");
  if (!name) go(back, "Who is the invoice for?", "error");
  if (gstin) {
    if (!/^\d{2}[A-Z0-9]{13}$/.test(gstin)) go(back, "That GSTIN doesn't look right: it's 15 characters, like 36ABCDE1234F1Z5.", "error");
    state = gstin.slice(0, 2); // the GSTIN says which state they're in
  }
  if (!STATES[state]) go(back, "Pick the customer's state (it decides CGST + SGST or IGST).", "error");
  if (!isDay(date) || date > todayIST()) go(back, "Pick the invoice date (not a future date).", "error");
  if (due && (!isDay(due) || due < date)) go(back, "The due date can't be before the invoice date.", "error");
  const items = readItems((k) => str(form, k));
  if (typeof items === "string") go(back, items, "error");
  const acc = await accountsSettings(), ours = acc.gstin.slice(0, 2);
  const gstRate = ours ? ((GST_RATES as readonly number[]).includes(rate) ? rate : 18) : 0;
  const t = invoiceTotals(items as Exclude<typeof items, string>, gstRate, ours, state);
  const db = createAdminClient(), fy = fyOf(date);
  const row = { fy, customer_name: name, customer_gstin: gstin || null, customer_address: str(form, "customer_address").slice(0, 400) || null, customer_state: state,
    customer_email: str(form, "customer_email").slice(0, 200) || null, items, gst_rate: gstRate, ...t, invoice_date: date, due_date: due || null,
    notes: str(form, "notes").slice(0, 1000) || null, created_by: user.id, recorded_by: user.id };
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data: last } = await db.from("invoices").select("number").eq("fy", fy).order("number", { ascending: false }).limit(1).maybeSingle();
    const { data, error } = await db.from("invoices").insert({ ...row, number: (last?.number ?? 0) + 1 }).select("id, number").single();
    if (!error) { revalidatePath("/accounts/invoices"); redirect(`/invoice/${data.id}?ok=${encodeURIComponent(`Invoice ${invoiceNo(fy, data.number)} made. Print it or save it as a PDF.`)}`); }
    if (error.code !== "23505") go(back, error.message, "error");
  }
  go(back, "Couldn't get an invoice number. Try again.", "error");
}

export async function markInvoicePaid(form: FormData) {
  const { user } = await requireFinance();
  const id = str(form, "id"), back = `/invoice/${id}`, on = str(form, "paid_on"), via = str(form, "paid_via");
  if (!isId(id)) go("/accounts/invoices", "Unknown invoice.", "error");
  if (!isDay(on) || on > todayIST()) go(back, "Pick the day it was paid (not a future date).", "error");
  if (!(via in PAY_METHODS)) go(back, "Pick how it was paid.", "error");
  const db = createAdminClient();
  const { data: inv } = await db.from("invoices").select("invoice_date, status").eq("id", id).maybeSingle();
  if (!inv || inv.status !== "issued") go(back, "Only an unpaid invoice can be marked paid.", "error");
  if (on < inv!.invoice_date) go(back, "It can't be paid before the invoice date.", "error");
  await db.from("invoices").update({ status: "paid", paid_on: on, paid_via: via, reference: str(form, "reference").slice(0, 120) || null, recorded_by: user.id, updated_at: new Date().toISOString() }).eq("id", id).eq("status", "issued");
  revalidatePath("/accounts/invoices"); refresh();
  go(back, "Marked as paid. It counts in Accounts from the day it was paid.");
}
export async function undoInvoicePaid(form: FormData) {
  const { user } = await requireFinance();
  const id = str(form, "id");
  if (!isId(id)) go("/accounts/invoices", "Unknown invoice.", "error");
  await createAdminClient().from("invoices").update({ status: "issued", paid_on: null, paid_via: null, reference: null, recorded_by: user.id, updated_at: new Date().toISOString() }).eq("id", id).eq("status", "paid");
  revalidatePath("/accounts/invoices"); refresh();
  go(`/invoice/${id}`, "Back to not paid.");
}
// A wrong invoice is cancelled, never deleted: its number stays used, with the reason.
export async function cancelInvoice(form: FormData) {
  const { user } = await requireFinance();
  const id = str(form, "id"), back = `/invoice/${id}`, why = str(form, "reason").slice(0, 300);
  if (!isId(id)) go("/accounts/invoices", "Unknown invoice.", "error");
  if (!why) go(back, "Say why it's cancelled.", "error");
  const { data } = await createAdminClient().from("invoices").update({ status: "cancelled", cancel_reason: why, recorded_by: user.id, updated_at: new Date().toISOString() }).eq("id", id).eq("status", "issued").select("id").maybeSingle();
  revalidatePath("/accounts/invoices");
  go(back, data ? "Cancelled. The number stays used." : "Only an unpaid invoice can be cancelled (undo the payment first).", data ? "ok" : "error");
}

/* ---------- sales incentives paid out by Accounts ---------- */
// One expense per person and month; deleting that expense removes the payout. Months already in payroll are paid there.
export async function payIncentive(form: FormData) {
  const { user } = await requireFinance();
  const who = str(form, "user_id"), month = str(form, "month"), on = str(form, "paid_on"), via = str(form, "paid_via");
  const back = `/accounts/incentives?m=${month.slice(0, 7)}`;
  if (!isId(who) || !/^\d{4}-\d{2}-01$/.test(month)) go("/accounts/incentives", "Unknown incentive.", "error");
  if (month.slice(0, 7) >= todayIST().slice(0, 7)) go(back, "A month's incentive is paid once the month is over.", "error");
  if (!isDay(on) || on > todayIST()) go(back, "Pick the day it was paid (not a future date).", "error");
  if (!(via in PAY_METHODS)) go(back, "Pick how it was paid.", "error");
  const db = createAdminClient();
  const [stats, { data: slip }, { data: paid }] = await Promise.all([
    periodStats([month], who), db.from("payslips").select("id").eq("user_id", who).eq("month", month).gt("incentive", 0).maybeSingle(),
    db.from("incentive_payouts").select("user_id").eq("user_id", who).eq("month", month).maybeSingle(),
  ]);
  const s = stats.find((r) => r.id === who), amount = Math.round((s?.incentive ?? 0) / 100) * 100;
  if (paid) go(back, "Already paid.", "error");
  if (slip) go(back, "This incentive is in the month's payroll: it's paid with the salary.", "error");
  if (!(amount > 0)) go(back, "Nothing to pay for that month.", "error");
  const name = s?.name || "Salesperson";
  const { data: exp, error } = await db.from("expenses").insert({ spent_on: on, category: "Sales incentives", payee: name.slice(0, 120), description: `Sales incentive: ${name}, ${monthLabel(month.slice(0, 7))}`.slice(0, 300),
    amount, gst_amount: 0, status: "paid", paid_via: via, paid_on: on, reference: str(form, "reference").slice(0, 120) || null, created_by: user.id, decided_by: user.id, decided_at: new Date().toISOString() }).select("id").single();
  if (error) go(back, error.message, "error");
  const { error: e2 } = await db.from("incentive_payouts").insert({ user_id: who, month, amount, paid_by: user.id, expense_id: exp!.id });
  if (e2) { await db.from("expenses").delete().eq("id", exp!.id); go(back, e2.code === "23505" ? "Someone paid it a moment ago." : e2.message, "error"); }
  await tell({ id: who, email: s?.email ?? null }, `Incentive paid: ${monthLabel(month.slice(0, 7))}`, [`Your sales incentive for ${monthLabel(month.slice(0, 7))}, ${rs(amount)}, has been paid (${PAY_METHODS[via as keyof typeof PAY_METHODS]}).`],
    { label: "My performance", url: `${siteUrl()}/sales/incentives` });
  revalidatePath("/accounts/incentives"); revalidatePath("/admin/sales"); refresh();
  go(back, `Paid ${rs(amount)} to ${name}. It's in Expenses under Sales incentives.`);
}
