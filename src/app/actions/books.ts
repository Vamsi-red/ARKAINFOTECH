"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireFinance } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { allRows, monthLabel, nextMonthStart, PAY_METHODS } from "@/lib/accounts";
import { matchStatement, parseStatement } from "@/lib/classes";
import { hours, trainerReport } from "@/lib/trainer-report";
import { addDays } from "@/lib/hr";
import { tell } from "@/lib/notify";
import { siteUrl } from "@/lib/email";

// Accounts: payment reconciliation, vendors and trainer pay. Accounts and admins only (requireFinance); writes with the service key.
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isMonth = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const go = (to: string, msg: string, kind: "ok" | "error" = "ok"): never => {
  const [path, hash] = to.split("#");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`);
};
const rs = (p: number) => "₹" + (p / 100).toLocaleString("en-IN");
const opt = (f: FormData, k: string, max: number) => str(f, k).slice(0, max) || null;

/* ---------- payment reconciliation ---------- */
const recBack = (f: FormData) => `/accounts/reconcile${isMonth(str(f, "month")) ? `?month=${str(f, "month")}` : ""}`;

// Tick payments as seen in the bank (or the Razorpay settlement) on a date.
export async function matchPayments(form: FormData) {
  const { user } = await requireFinance();
  const back = recBack(form), ids = form.getAll("payment_id").map(String).filter(isId).slice(0, 500), on = str(form, "matched_on");
  if (!ids.length) go(back, "Tick the payments you found in the bank.", "error");
  if (!isDay(on) || on > todayIST()) go(back, "Pick the date they reached the bank (not a future date).", "error");
  const db = createAdminClient();
  const { data: paid } = await db.from("payments").select("id").in("id", ids).eq("status", "paid");
  const rows = (paid ?? []).map((p) => ({ payment_id: p.id, matched_on: on, bank_ref: opt(form, "bank_ref", 200), recorded_by: user.id }));
  const { error } = await db.from("payment_matches").upsert(rows, { onConflict: "payment_id", ignoreDuplicates: true });
  if (error) go(back, error.message, "error");
  revalidatePath("/accounts/reconcile");
  go(back, `${rows.length} payment${rows.length === 1 ? "" : "s"} marked as matched.`);
}
export async function unmatchPayment(form: FormData) {
  await requireFinance();
  const id = str(form, "payment_id"), back = `${recBack(form)}${recBack(form).includes("?") ? "&" : "?"}tab=matched`;
  if (isId(id)) await createAdminClient().from("payment_matches").delete().eq("payment_id", id);
  revalidatePath("/accounts/reconcile");
  go(back, "Back in Not matched.");
}
// A bank statement or a Razorpay settlement report (CSV, uploaded or pasted): match each line to a paid payment from the last
// 6 months that isn't matched yet, by the Razorpay payment id or UTR in the line, or the exact amount within 3 days.
export async function importStatement(form: FormData) {
  const { user } = await requireFinance();
  const back = recBack(form), file = form.get("file");
  let text = str(form, "text");
  if (file instanceof File && file.size) {
    if (file.size > 900_000) go(back, "That file is too big. Export a shorter period (one month at a time).", "error");
    text = await file.text();
  }
  const lines = parseStatement(text);
  if (!lines.length) go(back, "Nothing to read. Upload the CSV from your bank or Razorpay, or paste its lines.", "error");
  const db = createAdminClient(), since = addDays(todayIST(), -183);
  const pays = await allRows((a, b) => db.from("payments").select("id, amount, paid_at, reference, razorpay_payment_id").eq("status", "paid").gte("paid_at", `${since}T00:00:00+05:30`).order("id").range(a, b));
  const done = new Set<string>();
  for (let i = 0; i < pays.length; i += 300) {
    const { data } = await db.from("payment_matches").select("payment_id").in("payment_id", pays.slice(i, i + 300).map((p) => p.id));
    for (const m of data ?? []) done.add(m.payment_id);
  }
  const open = pays.filter((p) => !done.has(p.id) && p.paid_at).map((p) => ({
    id: p.id, amount: p.amount, day: new Date(p.paid_at!).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), refs: [p.razorpay_payment_id, p.reference].filter((r): r is string => !!r) }));
  const { matched, unmatched } = matchStatement(lines, open), today = todayIST();
  if (matched.length) {
    const { error } = await db.from("payment_matches").upsert(matched.map((m) => ({ payment_id: m.paymentId, matched_on: m.line.date && m.line.date <= today ? m.line.date : today, bank_ref: m.line.raw.slice(0, 200), recorded_by: user.id })), { onConflict: "payment_id", ignoreDuplicates: true });
    if (error) go(back, error.message, "error");
  }
  revalidatePath("/accounts/reconcile");
  const credits = unmatched.filter((l) => l.amounts.length);
  go(back, `Read ${lines.length} line${lines.length === 1 ? "" : "s"}: ${matched.length} payment${matched.length === 1 ? "" : "s"} matched.${credits.length ? ` ${credits.length} line${credits.length === 1 ? "" : "s"} didn't match a recorded payment (e.g. ${credits.slice(0, 3).map((l) => `${l.date ?? "no date"} ${rs(Math.max(...l.amounts))}`).join(", ")}): check them, or tick payments by hand.` : ""}`);
}

/* ---------- vendors ---------- */
export async function saveVendor(form: FormData) {
  const { user } = await requireFinance();
  const id = str(form, "id"), name = str(form, "name").slice(0, 120), gstin = str(form, "gstin").toUpperCase().replace(/\s/g, "");
  const back = isId(id) ? `/accounts/vendors/${id}` : "/accounts/vendors";
  if (!name) go(back, "Add the vendor's name.", "error");
  if (gstin && !/^[0-9A-Z]{15}$/.test(gstin)) go(back, "A GSTIN has 15 letters and numbers.", "error");
  const row = { name, gstin: gstin || null, kind: opt(form, "kind", 60), phone: opt(form, "phone", 20), email: opt(form, "email", 120), ...(form.has("pay_to") ? { pay_to: opt(form, "pay_to", 300) } : {}), notes: opt(form, "notes", 1000), recorded_by: user.id };
  const db = createAdminClient();
  const { data, error } = isId(id) ? await db.from("vendors").update(row).eq("id", id).select("id").single() : await db.from("vendors").insert({ ...row, created_by: user.id }).select("id").single();
  if (error) go(back, error.code === "23505" ? `There's already a vendor called ${name}.` : error.message, "error");
  revalidatePath("/accounts/vendors");
  go(`/accounts/vendors/${data!.id}`, isId(id) ? "Saved." : `${name} added. Record their bills and payments here.`);
}
export async function setVendorActive(form: FormData) {
  const { user } = await requireFinance();
  const id = str(form, "id"), on = str(form, "active") === "1";
  if (!isId(id)) go("/accounts/vendors", "Unknown vendor.", "error");
  await createAdminClient().from("vendors").update({ active: on, recorded_by: user.id }).eq("id", id);
  revalidatePath("/accounts/vendors");
  go(`/accounts/vendors/${id}`, on ? "Active again." : "Marked inactive: hidden from the lists, payments kept.");
}

/* ---------- trainer pay ---------- */
const payBack = (f: FormData) => `/accounts/trainers${isMonth(str(f, "month")) ? `?month=${str(f, "month")}` : ""}`;

// A batch's hourly rate for its trainer (₹ an hour); empty = not paid by the class (e.g. on a salary).
export async function saveTrainerRate(form: FormData) {
  const { user } = await requireFinance();
  const batch = str(form, "batch_id"), back = `${payBack(form)}#rates`, raw = str(form, "rate").replace(/[₹,\s]/g, "");
  if (!isId(batch)) go(back, "Unknown batch.", "error");
  const db = createAdminClient();
  if (!raw) await db.from("trainer_rates").delete().eq("batch_id", batch);
  else {
    const rate = Math.round(Number(raw) * 100);
    if (!(rate > 0) || rate > 1e8) go(back, "Enter the rate in rupees an hour.", "error");
    const { error } = await db.from("trainer_rates").upsert({ batch_id: batch, rate, recorded_by: user.id, updated_at: new Date().toISOString() });
    if (error) go(back, error.message, "error");
  }
  revalidatePath("/accounts/trainers");
  go(back, raw ? "Rate saved." : "Rate removed.");
}

// Pay a trainer for a month that's over: the amount is worked out again from the classes held and the rates, recorded as one
// Trainer payments expense, and the trainer gets a bell and an email. Once per trainer and month.
export async function payTrainer(form: FormData) {
  const { user } = await requireFinance();
  const back = payBack(form), month = str(form, "month"), trainer = str(form, "trainer_id"), paidOn = str(form, "paid_on"), via = str(form, "paid_via"), today = todayIST();
  if (!isMonth(month) || month >= today.slice(0, 7)) go(back, "Pay a month once it's over.", "error");
  if (!isId(trainer)) go(back, "Unknown trainer.", "error");
  if (!isDay(paidOn) || paidOn > today) go(back, "Pick the date it was paid (not a future date).", "error");
  if (!(via in PAY_METHODS)) go(back, "Pick how it was paid.", "error");
  const [t] = await trainerReport(`${month}-01T00:00:00+05:30`, `${nextMonthStart(month)}T00:00:00+05:30`, trainer);
  if (!t?.pay) go(back, "Nothing to pay: no held classes with a rate this month.", "error");
  const db = createAdminClient();
  const { data: dup } = await db.from("trainer_payouts").select("id").eq("trainer_id", trainer).eq("month", month).maybeSingle();
  if (dup) go(back, `${t!.name} is already paid for ${monthLabel(month)}.`, "error");
  const { data: exp, error } = await db.from("expenses").insert({
    spent_on: paidOn, category: "Trainer payments", payee: t!.name, description: `Classes in ${monthLabel(month)}: ${t!.held} class${t!.held === 1 ? "" : "es"}, ${hours(t!.minutes)}`.slice(0, 300),
    amount: t!.pay, status: "paid", paid_via: via, paid_on: paidOn, reference: opt(form, "reference", 120), created_by: user.id, decided_by: user.id, decided_at: new Date().toISOString(),
  }).select("id").single();
  if (error || !exp) go(back, error?.message ?? "Could not record it.", "error");
  const { error: e2 } = await db.from("trainer_payouts").insert({ trainer_id: trainer, month, classes: t!.held, minutes: t!.minutes, amount: t!.pay, expense_id: exp!.id, paid_on: paidOn, recorded_by: user.id });
  if (e2) { await db.from("expenses").delete().eq("id", exp!.id); go(back, e2.code === "23505" ? `${t!.name} is already paid for ${monthLabel(month)}.` : e2.message, "error"); }
  await tell({ id: trainer, email: t!.email }, `Paid ${rs(t!.pay)} for ${monthLabel(month)}`, [`Arka paid you ${rs(t!.pay)} for ${t!.held} class${t!.held === 1 ? "" : "es"} (${hours(t!.minutes)}) in ${monthLabel(month)}, on ${paidOn}.`], { label: "Open my batches", url: `${siteUrl()}/trainer` });
  for (const p of ["/accounts/trainers", "/accounts/expenses", "/accounts"]) revalidatePath(p);
  go(back, `${t!.name} paid ${rs(t!.pay)} for ${monthLabel(month)}; recorded as a Trainer payments expense.`);
}
