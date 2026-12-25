"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { meFor, requireFinance, requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { EXPENSE_CATEGORIES, PAY_METHODS, REFUND_METHODS, financePeople, refundedOn } from "@/lib/accounts";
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
const refresh = () => { for (const p of ["/accounts", "/accounts/expenses", "/accounts/refunds", "/accounts/payments", "/admin/payments"]) revalidatePath(p); };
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
  let to = (await financePeople()).filter((p) => p.id !== user.id);
  // the only Accounts person can't approve their own claim: tell the admins
  if (!to.length) to = (await createAdminClient().from("profiles").select("id, email, role").eq("role", "admin").eq("is_demo", false)).data ?? [];
  await tell(to, `Expense claim from ${who}: ${rs(v.amount)}`,
    [`${v.category}: ${v.description}`, `Spent on ${v.spent_on}.`], { label: "Review the claim", url: `${siteUrl()}${EXP}#claims` });
  refresh(); revalidatePath(meFor(profile.role));
  go(back, "Claim sent to Accounts.");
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
  const others = (await financePeople()).filter((x) => x.id !== user.id);
  if (others.length) await tell(others, `Refund to pay: ${rs(amount)} to ${p!.profiles?.full_name || "a student"}`,
    [`Receipt ARKA-${p!.receipt_no}. Reason: ${reason}`, `Added by ${profile.full_name || profile.email}.`], { label: "Open refunds", url: `${siteUrl()}/accounts/refunds` });
  refresh();
  go("/accounts/refunds", `Refund of ${rs(amount)} added. Mark it paid once the money is sent.`);
}

export async function payRefund(form: FormData) {
  const { user } = await requireFinance();
  const id = str(form, "id"), method = str(form, "method"), on = str(form, "paid_on") || todayIST(), ref = str(form, "reference").slice(0, 120) || null;
  const back = "/accounts/refunds";
  if (!isId(id)) go(back, "Nothing to pay.", "error");
  if (!(method in REFUND_METHODS)) go(back, "Pick how the money was sent.", "error");
  if (!isDay(on) || on > todayIST()) go(back, "Pick the day it was sent (not a future date).", "error");
  const db = createAdminClient();
  const { data: r } = await db.from("refunds").update({ status: "paid", method, reference: ref, paid_on: on, decided_by: user.id, decided_at: new Date().toISOString() })
    .eq("id", id).eq("status", "pending").select("*").maybeSingle();
  if (!r) go(back, "Already handled.");
  const { data: p } = await db.from("payments").select("id, amount, receipt_no, profiles!payments_student_id_fkey(full_name, email)").eq("id", r!.payment_id).single();
  // everything on the payment has come back: mark the payment refunded
  if (p && (await refundedOn(p.id)).paid >= p.amount) await db.from("payments").update({ status: "refunded" }).eq("id", p.id).eq("status", "paid");
  if (p?.profiles?.email) await sendEmail(p.profiles.email, `Refund of ${rs(r!.amount)} sent`, [
    `Hi ${p.profiles.full_name || "there"},`, `We've sent you a refund of ${rs(r!.amount)} against receipt ARKA-${p.receipt_no}, by ${REFUND_METHODS[method as keyof typeof REFUND_METHODS]} on ${on}.${ref ? ` Reference: ${ref}.` : ""}`,
    "Depending on your bank it can take a few working days to show up. Reply to this email if you have any questions.",
  ]);
  refresh();
  go(back, `Refund of ${rs(r!.amount)} marked as sent. The student has been emailed.`);
}

export async function cancelRefund(form: FormData) {
  const { user } = await requireFinance();
  const { data } = await createAdminClient().from("refunds").update({ status: "cancelled", decided_by: user.id, decided_at: new Date().toISOString() })
    .eq("id", str(form, "id")).eq("status", "pending").select("id").maybeSingle();
  refresh();
  go("/accounts/refunds", data ? "Refund cancelled." : "Already handled.");
}

/* ---------- receipt details ---------- */
export async function saveAccountsSettings(form: FormData) {
  await requireFinance();
  const gstin = str(form, "gstin").toUpperCase(), sac = str(form, "sac"), back = "/accounts#settings";
  if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) go(back, "That GSTIN doesn't look right: it's 15 characters, like 36ABCDE1234F1Z5.", "error");
  if (sac && !/^\d{4,8}$/.test(sac)) go(back, "The SAC code is 4 to 8 digits.", "error");
  const { error } = await createAdminClient().from("admin_settings").upsert({ key: "accounts", value: { gstin, sac } });
  if (error) go(back, error.message, "error");
  revalidatePath("/accounts");
  go(back, "Saved. Receipts now show these details.");
}
