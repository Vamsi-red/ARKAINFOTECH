"use server";
// Operations: purchase requests (anyone asks, Operations approves, Accounts buys and records the expense), the issue desk
// (anyone reports, Operations assigns and resolves), and documents. Written with the service key after checks;
// recorded_by names who did it in the history.
import { approvalLimits, overLimit } from "@/lib/rules";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireFinance, requireOps, requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { siteUrl } from "@/lib/email";
import { notify, tell } from "@/lib/notify";
import { isDay, STAFF_ROLES } from "@/lib/hr";
import { workFor } from "@/lib/work";
import { EXPENSE_CATEGORIES, PAY_METHODS } from "@/lib/accounts";
import { dayLabel } from "@/lib/periods";
import { DOC_CATEGORY, ISSUE_AREA, ownFile, RENEWAL_KINDS, type RenewalKind } from "@/lib/ops";
import { has, roleOrAdmin } from "@/lib/roles";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const opt = (f: FormData, k: string, max: number) => str(f, k).slice(0, max) || null;
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const go = (to: string, msg: string, kind: "ok" | "error" = "ok"): never => {
  const [path, hash] = to.split("#");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`);
};
const rupees = (v: string) => { const n = Number(v.replace(/[₹,\s]/g, "")); return Number.isFinite(n) && n > 0 && n <= 1e8 ? Math.round(n * 100) : NaN; };
const rs = (p: number) => "₹" + (p / 100).toLocaleString("en-IN");
const nowIso = () => new Date().toISOString();
const refresh = () => { for (const p of ["/operations", "/accounts/purchases", "/accounts", "/admin"]) revalidatePath(p, "layout"); };
// Who hears about new requests: the Operations team, or the admins when there's none yet. Same for Accounts.
// The role's people other than whoever acted (their own request still needs someone else); admins when nobody is left.
async function admins(not?: string) {
  return (await createAdminClient().from("profiles").select("id, email, role").eq("role", "admin").eq("is_demo", false).neq("id", not ?? "00000000-0000-0000-0000-000000000000")).data ?? [];
}
async function people(role: "operations" | "accounts", not?: string) {
  const { data } = await createAdminClient().from("profiles").select("id, email, role, extra_roles").or(roleOrAdmin(role)).eq("is_demo", false).neq("id", not ?? "00000000-0000-0000-0000-000000000000");
  const own = (data ?? []).filter((p) => has(p, role));
  return own.length ? own : (data ?? []).filter((p) => p.role === "admin");
}
const profileOf = async (id: string) => (await createAdminClient().from("profiles").select("id, email, full_name, role, extra_roles").eq("id", id).maybeSingle()).data;
const who = (p: { full_name?: string | null; email?: string | null } | null) => p?.full_name || p?.email || "Someone";

/* ---------- purchase requests ---------- */
export async function requestPurchase(form: FormData) {
  const { user, profile } = await requireStaff();
  const back = `${workFor(profile.role)}?tab=requests`, id = str(form, "id"), item = str(form, "item").slice(0, 200), qty = Number(str(form, "quantity") || 1);
  const estimate = rupees(str(form, "estimate")), needed = str(form, "needed_by");
  if (!isId(id)) go(back, "Something went wrong: reload the page and try again.", "error");
  if (!item) go(back, "Say what you need.", "error");
  if (!Number.isInteger(qty) || qty < 1 || qty > 10000) go(back, "Enter how many (1 or more).", "error");
  if (Number.isNaN(estimate)) go(back, "Enter what it will roughly cost in all, in rupees.", "error");
  if (needed && (!isDay(needed) || needed < todayIST())) go(back, "Pick a date from today on for when it's needed, or leave it empty.", "error");
  const db = createAdminClient();
  const { error } = await db.from("purchase_requests").insert({ id, requested_by: user.id, department_id: profile.department_id, item, details: opt(form, "details", 2000), quantity: qty,
    estimate, needed_by: needed || null, quote_path: ownFile(str(form, "quote_path"), "purchases", id), recorded_by: user.id });
  if (error) go(back, error.code === "23505" ? "That request was sent already." : error.message, "error");
  const lim = await approvalLimits(), over = lim.purchase > 0 && estimate > lim.purchase; // over the limit: an admin approves (Admin → Rules)
  const to = await people("operations", user.id), extra = over ? (await admins(user.id)).filter((a) => !to.some((t) => t.id === a.id)) : [];
  await tell([...to, ...extra], `Purchase request: ${item}`, [`${who(profile)} asks for ${qty} × ${item}, about ${rs(estimate)} in all${needed ? `, needed by ${needed}` : ""}.`,
    over ? `It's over the ${rs(lim.purchase)} limit, so an admin approves it in Operations → Purchases.` : "Approve or turn it down in Operations → Purchases."],
    { label: "Open purchase requests", url: `${siteUrl()}/operations/purchases` });
  refresh(); revalidatePath(back.split("?")[0]);
  go(back, "Sent to Operations for approval. You'll hear back here and by email.");
}
export async function cancelPurchase(form: FormData) {
  const { user, profile } = await requireStaff();
  const back = `${workFor(profile.role)}?tab=requests`, id = str(form, "id");
  if (!isId(id)) go(back, "Unknown request.", "error");
  const { data } = await createAdminClient().from("purchase_requests").update({ status: "cancelled", recorded_by: user.id, updated_at: nowIso() })
    .eq("id", id).eq("requested_by", user.id).eq("status", "requested").select("id").maybeSingle();
  refresh();
  go(back, data ? "Request cancelled." : "It was already decided, so it can't be cancelled here.", data ? "ok" : "error");
}
// Operations approves or turns down a request (never their own). Approved ones go to Accounts to buy.
export async function decidePurchase(form: FormData) {
  const { user, profile, isAdmin } = await requireOps();
  const back = "/operations/purchases", id = str(form, "id"), yes = str(form, "decision") === "approve", note = opt(form, "note", 500);
  if (!isId(id)) go(back, "Unknown request.", "error");
  if (!yes && !note) go(back, "Say why it's turned down, so they know.", "error");
  const db = createAdminClient();
  const { data: p } = await db.from("purchase_requests").select("*").eq("id", id).maybeSingle();
  if (!p || p.status !== "requested") go(back, "That request isn't waiting any more.", "error");
  if (p!.requested_by === user.id) go(back, "Someone else has to approve your own request.", "error");
  const lim = await approvalLimits();
  if (yes && overLimit(lim, "purchase", p!.estimate, isAdmin)) go(back, `It's over the ${rs(lim.purchase)} limit: an admin approves this one.`, "error");
  const { error } = await db.from("purchase_requests").update({ status: yes ? "approved" : "rejected", decided_by: user.id, decided_at: nowIso(), decision_note: note, recorded_by: user.id, updated_at: nowIso() })
    .eq("id", id).eq("status", "requested");
  if (error) go(back, error.message, "error");
  const asker = await profileOf(p!.requested_by), work = `${siteUrl()}${workFor(asker?.role)}?tab=requests`;
  if (asker) await tell(asker, yes ? `Approved: ${p!.item}` : `Turned down: ${p!.item}`, [yes ? `${who(profile)} approved your request for ${p!.quantity} × ${p!.item}. Accounts will buy it.` : `${who(profile)} turned down your request for ${p!.quantity} × ${p!.item}.`, ...(note ? [`Note: ${note}`] : [])],
    { label: "Open my requests", url: work });
  if (yes) await tell(await people("accounts", user.id), `To buy: ${p!.item}`, [`${who(profile)} approved ${p!.quantity} × ${p!.item} (about ${rs(p!.estimate)}) for ${who(asker)}.`, "Record it in Accounts → Purchases when it's bought."],
    { label: "Open purchases", url: `${siteUrl()}/accounts/purchases` });
  refresh();
  go(back, yes ? "Approved. Accounts has been told." : "Turned down; they've been told.");
}
// Accounts records the purchase: one paid expense, linked to the request.
export async function buyPurchase(form: FormData) {
  const { user } = await requireFinance();
  const back = "/accounts/purchases", id = str(form, "id"), expenseId = str(form, "expense_id"), amount = rupees(str(form, "amount")), on = str(form, "paid_on");
  const category = str(form, "category"), via = str(form, "paid_via"), vendorId = str(form, "vendor_id");
  if (!isId(id) || !isId(expenseId)) go(back, "Something went wrong: reload the page and try again.", "error");
  if (Number.isNaN(amount)) go(back, "Enter what it cost, in rupees.", "error");
  if (!isDay(on) || on > todayIST()) go(back, "Pick the date it was paid (not a future date).", "error");
  if (!(EXPENSE_CATEGORIES as readonly string[]).includes(category)) go(back, "Pick a category.", "error");
  if (!(via in PAY_METHODS)) go(back, "Pick how it was paid.", "error");
  const db = createAdminClient();
  const [{ data: p }, { data: vendor }] = await Promise.all([
    db.from("purchase_requests").select("*").eq("id", id).maybeSingle(),
    isId(vendorId) ? db.from("vendors").select("id, name").eq("id", vendorId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!p || p.status !== "approved" || p.expense_id) go(back, "That purchase isn't waiting to be bought any more.", "error");
  const bill = str(form, "bill_path"), asker = await profileOf(p!.requested_by);
  const { error } = await db.from("expenses").insert({ id: expenseId, spent_on: on, category, payee: vendor?.name ?? opt(form, "payee", 120), vendor_id: vendor?.id ?? null,
    description: `Purchase: ${p!.quantity} × ${p!.item}`.slice(0, 300), amount, status: "paid", paid_via: via, paid_on: on, reference: opt(form, "reference", 120),
    bill_path: bill.startsWith(`expenses/${expenseId}/`) && bill.length <= 300 ? bill : null, created_by: user.id, decided_by: user.id, decided_at: nowIso(), note: `Requested by ${who(asker)}` });
  if (error) go(back, error.message, "error");
  const { data: done } = await db.from("purchase_requests").update({ expense_id: expenseId, recorded_by: user.id, updated_at: nowIso() }).eq("id", id).is("expense_id", null).select("id").maybeSingle();
  if (!done) { await db.from("expenses").delete().eq("id", expenseId); go(back, "Someone recorded it a moment ago.", "error"); }
  if (asker) await tell(asker, `Bought: ${p!.item}`, [`Accounts bought ${p!.quantity} × ${p!.item} on ${on}.`], { label: "Open my requests", url: `${siteUrl()}${workFor(asker.role)}?tab=requests` });
  refresh(); revalidatePath("/accounts/expenses");
  go(back, `Recorded: ${rs(amount)} for ${p!.item}, under ${category} in Expenses.`);
}

/* ---------- issues ---------- */
export async function reportIssue(form: FormData) {
  const { user, profile } = await requireStaff();
  const back = `${workFor(profile.role)}?tab=requests`, id = str(form, "id"), title = str(form, "title").slice(0, 200), area = str(form, "area"), priority = str(form, "priority");
  if (!isId(id)) go(back, "Something went wrong: reload the page and try again.", "error");
  if (!title) go(back, "Say what's wrong.", "error");
  if (!(area in ISSUE_AREA)) go(back, "Pick what it's about.", "error");
  const pr = priority === "high" || priority === "low" ? priority : "normal";
  const { error } = await createAdminClient().from("issues").insert({ id, raised_by: user.id, area, title, details: opt(form, "details", 2000), place: opt(form, "place", 120), priority: pr,
    photo_path: ownFile(str(form, "photo_path"), "issues", id), recorded_by: user.id });
  if (error) go(back, error.code === "23505" ? "That issue was sent already." : error.message, "error");
  await tell(await people("operations", user.id), `${pr === "high" ? "Urgent issue" : "Issue"}: ${title}`, [`${who(profile)} reported: ${title}${str(form, "place") ? ` (${str(form, "place")})` : ""}.`, "See it in Operations → Issues."],
    { label: "Open issues", url: `${siteUrl()}/operations/issues` });
  refresh(); revalidatePath(back.split("?")[0]);
  go(back, "Reported to Operations. You'll hear when it's fixed.");
}
// Operations assigns, starts and resolves; the person it's given to can start and resolve it too.
export async function updateIssue(form: FormData) {
  const { user, profile } = await requireStaff();
  const ops = profile.role === "admin" || has(profile, "operations"), id = str(form, "id"), act = str(form, "act");
  const back = ops && str(form, "from") === "ops" ? "/operations/issues" : `${workFor(profile.role)}?tab=requests`;
  if (!isId(id)) go(back, "Unknown issue.", "error");
  const db = createAdminClient();
  const { data: i } = await db.from("issues").select("*").eq("id", id).maybeSingle();
  if (!i || (!ops && i.assignee_id !== user.id)) go(back, "That issue isn't yours to change.", "error");
  if (act === "assign") {
    if (!ops) go(back, "Only Operations gives issues to people.", "error");
    const to = str(form, "assignee_id"), person = isId(to) ? await profileOf(to) : null;
    if (to && (!person || person.role === "student")) go(back, "Pick someone on the team.", "error");
    await db.from("issues").update({ assignee_id: person?.id ?? null, status: person && i!.status === "open" ? "doing" : i!.status, recorded_by: user.id, updated_at: nowIso() }).eq("id", id);
    if (person && person.id !== user.id) await tell(person, `Issue for you: ${i!.title}`, [`${who(profile)} asked you to look at: ${i!.title}${i!.place ? ` (${i!.place})` : ""}.`, ...(i!.details ? [i!.details] : [])],
      { label: "Open it", url: `${siteUrl()}${workFor(person.role)}?tab=requests` });
    refresh();
    go(back, person ? `Given to ${who(person)}.` : "Not given to anyone now.");
  }
  if (act === "doing" && i!.status === "open") await db.from("issues").update({ status: "doing", recorded_by: user.id, updated_at: nowIso() }).eq("id", id);
  if (act === "resolve") {
    const note = opt(form, "resolution", 1000);
    if (!note) go(back, "Say what was done, so they know.", "error");
    await db.from("issues").update({ status: "resolved", resolution: note, resolved_at: nowIso(), recorded_by: user.id, updated_at: nowIso() }).eq("id", id);
    const raiser = await profileOf(i!.raised_by);
    if (raiser && raiser.id !== user.id) await tell(raiser, `Fixed: ${i!.title}`, [`${who(profile)} marked your issue as resolved: ${note}`, "If it's still a problem, reopen it from My Work → Requests."],
      { label: "Open my requests", url: `${siteUrl()}${workFor(raiser.role)}?tab=requests` });
  }
  refresh();
  go(back, act === "resolve" ? "Resolved; they've been told." : "Marked as being fixed.");
}
export async function reopenIssue(form: FormData) {
  const { user, profile } = await requireStaff();
  const back = `${workFor(profile.role)}?tab=requests`, id = str(form, "id");
  if (!isId(id)) go(back, "Unknown issue.", "error");
  const db = createAdminClient();
  const { data } = await db.from("issues").update({ status: "open", resolved_at: null, recorded_by: user.id, updated_at: nowIso() }).eq("id", id).eq("raised_by", user.id).eq("status", "resolved").select("title, assignee_id").maybeSingle();
  if (!data) go(back, "Only a resolved issue you reported can be reopened.", "error");
  const mate = data!.assignee_id ? await profileOf(data!.assignee_id) : null; // whoever had it hears first; else Operations
  const opsTeam = has(mate, "operations") || mate?.role === "admin";
  await tell(mate ? [mate] : await people("operations", user.id), `Reopened: ${data!.title}`, [`${who(profile)} says it's still a problem: ${data!.title}.`],
    { label: "Open issues", url: `${siteUrl()}${mate && !opsTeam ? `${workFor(mate.role)}?tab=requests` : "/operations/issues"}` });
  refresh();
  go(back, mate ? `Reopened. ${mate.full_name || "Whoever had it"} has been told.` : "Reopened. Operations has been told.");
}

/* ---------- documents ---------- */
// Team documents: admins, HR and Operations. A company's documents: admins and Placements.
const canFile = (p: { role: string; extra_roles: string[] }, company: boolean) => p.role === "admin" || (company ? has(p, "placement") : has(p, "hr") || has(p, "operations"));
// Department heads may file and remove documents for their own department only.
const heads = async (me: string, dept: string | null) => !!dept && isId(dept) && !!(await createAdminClient().from("departments").select("id").eq("id", dept).eq("head_id", me).maybeSingle()).data;
const safeBack = (v: string, fallback: string) => /^\/(admin|hr|operations|placement-cell|accounts|sales|trainer|manager)(\/[\w/-]*)?(\?[\w=&-]*)?$/.test(v) ? v : fallback;
export async function saveDocument(form: FormData) {
  const { user, profile } = await requireStaff();
  const company = str(form, "company_id"), back = safeBack(str(form, "back"), `${workFor(profile.role)}?tab=documents`);
  const id = str(form, "id"), title = str(form, "title").slice(0, 160), dept = str(form, "department_id"), category = isId(company) ? "company" : str(form, "category");
  const needs_ack = !isId(company) && form.get("needs_ack") === "on";
  if (!canFile(profile, isId(company)) && (isId(company) || !(await heads(user.id, dept)))) go(back, "You can't add documents here.", "error");
  if (!isId(id)) go(back, "Something went wrong: reload the page and try again.", "error");
  const path = ownFile(str(form, "path"), "docs", id);
  if (!title) go(back, "Give the document a title.", "error");
  if (!path) go(back, "Choose the file and wait for it to upload.", "error");
  if (!(category in DOC_CATEGORY) || (!isId(company) && category === "company")) go(back, "Pick a category.", "error");
  const { error } = await createAdminClient().from("documents").insert({ id, title, description: opt(form, "description", 500), category, department_id: !isId(company) && isId(dept) ? dept : null,
    company_id: isId(company) ? company : null, path: path!, created_by: user.id, recorded_by: user.id, needs_ack });
  if (error) go(back, error.code === "23505" ? "That document was added already." : error.message, "error");
  if (needs_ack) { // everyone it's for gets a bell to read and confirm it
    let q = createAdminClient().from("profiles").select("id, role").in("role", [...STAFF_ROLES]).eq("is_demo", false).neq("id", user.id);
    if (isId(dept)) q = q.eq("department_id", dept);
    const { data: team } = await q;
    await notify((team ?? []).map((p) => ({ user_id: p.id, title: `Please read and confirm: ${title}`, body: "Open it under Documents, then press I've read it.", url: `${workFor(p.role)}?tab=documents#doc-${id}`, key: `ack:${id}:${p.id}` })));
  }
  revalidatePath(back.split("?")[0]);
  go(back, `“${title}” added${needs_ack ? ": everyone it's for has been asked to confirm they've read it" : ""}.`);
}
// "I've read it" on a document that asks for it.
export async function ackDocument(form: FormData) {
  const { user, profile } = await requireStaff();
  const id = str(form, "id"), back = safeBack(str(form, "back"), `${workFor(profile.role)}?tab=documents`), db = createAdminClient();
  const { data: d } = isId(id) ? await db.from("documents").select("id, department_id").eq("id", id).eq("needs_ack", true).is("company_id", null).maybeSingle() : { data: null };
  if (!d || (d.department_id && d.department_id !== profile.department_id && profile.role !== "admin")) go(back, "That document isn't for you.", "error");
  await db.from("document_acks").upsert({ document_id: id, user_id: user.id }, { ignoreDuplicates: true });
  revalidatePath("/", "layout");
  go(back, "Thanks: noted that you've read it.");
}
export async function deleteDocument(form: FormData) {
  const { user, profile } = await requireStaff();
  const id = str(form, "id"), back = safeBack(str(form, "back"), `${workFor(profile.role)}?tab=documents`);
  const db = createAdminClient();
  const { data: d } = isId(id) ? await db.from("documents").select("id, title, path, company_id, department_id").eq("id", id).maybeSingle() : { data: null };
  if (!d) go(back, "That document isn't there any more.", "error");
  if (!canFile(profile, !!d!.company_id) && (!!d!.company_id || !(await heads(user.id, d!.department_id)))) go(back, "You can't remove documents here.", "error");
  await db.from("documents").delete().eq("id", id);
  await db.storage.from("work-files").remove([d!.path]);
  revalidatePath(back.split("?")[0]);
  go(back, `“${d!.title}” removed.`);
}

/* ---------- renewals ---------- */
const REN = "/operations/renewals";
// What an Accounts bill for a renewal is filed under.
const RENEWAL_CATEGORY: Record<RenewalKind, (typeof EXPENSE_CATEGORIES)[number]> = { domain: "Software & tools", software: "Software & tools", internet: "Utilities & internet",
  insurance: "Other", rent: "Rent", licence: "Taxes & fees", maintenance: "Other", other: "Other" };
// Who can look after a renewal: people who can open Operations (so the reminder's link works for them).
async function canOwn(id: string) {
  const p = await profileOf(id);
  return !!p && (p.role === "admin" || has(p, "operations"));
}

export async function saveRenewal(form: FormData) {
  const { user } = await requireOps();
  const id = str(form, "id"), name = str(form, "name").slice(0, 120), kind = str(form, "kind"), due = str(form, "due_on"), every = str(form, "every_months");
  const owner = str(form, "owner_id"), vendor = str(form, "vendor_id"), amount = str(form, "amount") ? rupees(str(form, "amount")) : null;
  if (!name || !(kind in RENEWAL_KINDS)) go(REN, "Give it a name and a type.", "error");
  if (!isDay(due)) go(REN, "Pick the date it's due.", "error");
  if (Number.isNaN(amount)) go(REN, "Enter what it costs in rupees, or leave it empty.", "error");
  if (every && !(/^\d+$/.test(every) && +every >= 1 && +every <= 60)) go(REN, "Repeats every 1 to 60 months, or leave it empty for a one-off.", "error");
  if (owner && !(isId(owner) && (await canOwn(owner)))) go(REN, "Pick someone from Operations (or an admin) to look after it.", "error");
  const row = { name, kind, due_on: due, amount, every_months: every ? +every : null, owner_id: owner || null, vendor_id: isId(vendor) ? vendor : null, note: opt(form, "note", 500), recorded_by: user.id };
  const db = createAdminClient();
  const { error } = isId(id) ? await db.from("renewals").update(row).eq("id", id) : await db.from("renewals").insert(row);
  if (error) go(REN, error.message, "error");
  revalidatePath("/operations", "layout"); go(REN, `Saved: ${name}.`);
}

// Renewed: the next due date moves on (or the item leaves the list when it won't come up again), and the bill can go to Accounts' "To pay".
export async function markRenewed(form: FormData) {
  const { user } = await requireOps();
  const id = str(form, "id"), was = str(form, "was"), next = str(form, "next_due"), toAccounts = form.get("to_accounts") === "on";
  const cost = str(form, "cost") ? rupees(str(form, "cost")) : null;
  if (!isId(id) || !isDay(was)) go(REN, "Something went wrong: reload the page and try again.", "error");
  if (next && (!isDay(next) || next <= was)) go(REN, "The next due date has to be after this one.", "error");
  if (toAccounts && !cost) go(REN, "Enter what it cost, so Accounts knows what to pay.", "error");
  const db = createAdminClient();
  const { data: r } = await db.from("renewals").select("*, vendors(name)").eq("id", id).eq("due_on", was).maybeSingle();
  if (!r) go(REN, "Someone marked it already.", "error");
  const { data: done } = next
    ? await db.from("renewals").update({ due_on: next, recorded_by: user.id }).eq("id", id).eq("due_on", was).select("id").maybeSingle()
    : await db.from("renewals").delete().eq("id", id).eq("due_on", was).select("id").maybeSingle();
  if (!done) go(REN, "Someone marked it already.", "error");
  if (toAccounts && cost) {
    const { error } = await db.from("expenses").insert({ spent_on: todayIST(), category: RENEWAL_CATEGORY[r!.kind as RenewalKind], payee: r!.vendors?.name ?? null, vendor_id: r!.vendor_id,
      description: `Renewal: ${r!.name}`.slice(0, 300), amount: cost, status: "approved", created_by: user.id, decided_by: user.id, decided_at: nowIso() });
    if (error) go(REN, `Marked as renewed, but the bill couldn't go to Accounts: ${error.message}`, "error");
    const team = await people("accounts", user.id);
    await notify(team.map((p) => ({ user_id: p.id, title: `Bill to pay: ${r!.name} (${rs(cost)})`, body: "A renewal Operations just made. It's under Expenses → To pay.", url: "/accounts/expenses#topay", key: `renewal-bill:${id}:${was}:${p.id}` })));
    revalidatePath("/accounts", "layout");
  }
  revalidatePath("/operations", "layout");
  go(REN, `${r!.name} renewed${next ? `; next due ${dayLabel(next)}` : " and taken off the list"}${toAccounts ? ". The bill is with Accounts to pay." : "."}`);
}

export async function deleteRenewal(form: FormData) {
  await requireOps();
  const id = str(form, "id");
  if (!isId(id)) go(REN, "Nothing to remove.", "error");
  await createAdminClient().from("renewals").delete().eq("id", id);
  revalidatePath("/operations", "layout"); go(REN, "Removed. The history keeps a record.");
}
