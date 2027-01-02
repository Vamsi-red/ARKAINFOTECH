import "server-only";
import crypto from "node:crypto";
import { createAdminClient } from "./supabase/admin";
import { getAttribution } from "./attribution";
import { sendEmail, siteUrl } from "./email";
import { MIN_ENROL } from "./gst";

// Step 1 passes a Turnstile check and gets this ticket; step 2 (pay) needs it, so bots can't
// create accounts or Razorpay orders by calling the pay action directly. Valid 2 hours.
// ponytail: keyed off the service role key (already a server-only secret), no extra env var.
const key = () => crypto.createHash("sha256").update(`arka-register:${process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""}`).digest();
const sign = (body: string) => crypto.createHmac("sha256", key()).update(body).digest("base64url");
export const ticketFor = (email: string) => {
  const body = `${email.toLowerCase()}|${Date.now() + 2 * 3600_000}`;
  return `${Buffer.from(body).toString("base64url")}.${sign(body)}`;
};
export function ticketOk(ticket: string, email: string) {
  const [b, s] = ticket.split(".");
  if (!b || !s) return false;
  const body = Buffer.from(b, "base64url").toString();
  const want = Buffer.from(sign(body)), got = Buffer.from(s);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return false;
  const [e, exp] = body.split("|");
  return e === email.toLowerCase() && Number(exp) > Date.now();
}

export const newLinkCode = () => Array.from(crypto.randomBytes(8), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");

// Paid so far on a link (paise, before GST).
export async function linkPaid(code: string) {
  const { data } = await createAdminClient().from("payments").select("amount, gst_amount").eq("link_code", code).eq("status", "paid");
  return (data ?? []).reduce((a, p) => a + p.amount - p.gst_amount, 0);
}

// Open link by code with what's paid and what's left, or null when unknown, cancelled, fully paid,
// or expired before anything was paid (once part-paid, the balance can be paid any time).
export async function openLink(code: string) {
  if (!/^[A-Z0-9]{6,12}$/.test(code)) return null;
  const { data } = await createAdminClient().from("registration_links").select("*").eq("code", code).maybeSingle();
  if (!data || data.cancelled || data.payment_id) return null;
  const paid = await linkPaid(code);
  if (paid >= data.fee || (!paid && new Date(data.expires_at) < new Date())) return null;
  const balance = data.fee - paid;
  // the first payment registers the student, so it's always at least ₹1,000 (or the counsellor's higher minimum); later parts: their minimum or any amount
  return { ...data, paid, balance, min: Math.min(paid ? data.min_amount ?? 100 : Math.max(MIN_ENROL, data.min_amount ?? 0), balance) };
}

// Agreed fees: enrol links with a payment or an open balance (existing students' fees set on Operations > Student fees have
// no payment yet). Listed price, agreed fee, paid (before GST), fully paid or not, and whether the student already has the
// course (existing students keep access while they pay). For one student's portal, or (no student) the latest 300. Paise.
export type FeeLink = { code: string; studentId: string; courseIds: string[]; titles: string[]; list: number; fee: number; paid: number; balance: number; open: boolean; enrolled: boolean; lastPaid: string; parts: number };
export async function feeLinks(studentId?: string): Promise<FeeLink[]> {
  const db = createAdminClient();
  let q = db.from("payments").select("link_code, student_id, amount, gst_amount, paid_at").eq("status", "paid").not("link_code", "is", null).order("paid_at", { ascending: false }).limit(2000);
  let d = db.from("instalments").select("student_id, note").is("payment_id", null).like("note", "Balance · link %");
  if (studentId) { q = q.eq("student_id", studentId); d = d.eq("student_id", studentId); }
  const [{ data: pays }, { data: dues }] = await Promise.all([q, d]);
  const owner = new Map((dues ?? []).map((x) => [x.note!.slice(15), x.student_id]));
  const codes = [...new Set([...(pays ?? []).map((p) => p.link_code!), ...owner.keys()])].slice(0, 300);
  if (!codes.length) return [];
  const { data: links } = await db.from("registration_links").select("code, course_ids, fee, payment_id").in("code", codes);
  const who = [...new Set([...(pays ?? []).map((p) => p.student_id), ...owner.values()])];
  const [{ data: cs }, { data: enr }] = await Promise.all([
    db.from("courses").select("id, title, fee").in("id", [...new Set((links ?? []).flatMap((l) => l.course_ids))]),
    db.from("enrolments").select("student_id, course_id").eq("status", "active").in("student_id", who),
  ]);
  return codes.map((code) => {
    const l = (links ?? []).find((x) => x.code === code), mine = (pays ?? []).filter((p) => p.link_code === code), sid = mine[0]?.student_id ?? owner.get(code);
    if (!l || !sid) return null;
    const paid = mine.reduce((a, p) => a + p.amount - p.gst_amount, 0), picked = l.course_ids.map((id) => cs?.find((c) => c.id === id));
    return { code, studentId: sid, courseIds: l.course_ids, titles: picked.map((c) => c?.title ?? "Course"), list: picked.reduce((a, c) => a + (c?.fee ?? 0) * 100, 0),
      fee: l.fee, paid, balance: Math.max(0, l.fee - paid), open: !!l.payment_id || paid >= l.fee,
      enrolled: l.course_ids.every((c) => (enr ?? []).some((e) => e.student_id === sid && e.course_id === c)), lastPaid: mine[0]?.paid_at ?? "", parts: mine.length };
  }).filter((x): x is FeeLink => !!x);
}

// Student account for this email: the existing one, or a new one (no password: they sign in with
// Google or "Forgot password"). An existing profile's name/phone are never changed from here.
export async function studentFor(name: string, email: string, phone: string): Promise<string | null> {
  const db = createAdminClient();
  const { data: existing } = await db.from("profiles").select("id").ilike("email", email.replace(/[\\%_]/g, "\\$&")).maybeSingle(); // escaped: "_" is common in emails
  if (existing) return existing.id;
  const { data, error } = await db.auth.admin.createUser({ email, email_confirm: true, user_metadata: { full_name: name, phone, created_via: "enrol" } });
  if (error || !data.user) { console.error("register createUser", error); return null; }
  await db.from("profiles").update({ phone, signup_channel: (await getAttribution()).channel }).eq("id", data.user.id);
  return data.user.id;
}

// After an /enrol payment: an account made by /enrol that has never signed in gets its login details once,
// with its own random temporary password (never one shared password, never stored anywhere).
export async function sendLoginDetails(studentId: string) {
  const db = createAdminClient();
  const { data: { user } } = await db.auth.admin.getUserById(studentId);
  const meta = (user?.user_metadata ?? {}) as { created_via?: string; login_sent?: boolean; full_name?: string };
  if (!user?.email || meta.created_via !== "enrol" || meta.login_sent || user.last_sign_in_at) return false;
  const pick = (set: string, n: number) => Array.from(crypto.randomBytes(n), (b) => set[b % set.length]).join("");
  const password = `Arka-${pick("ABCDEFGHJKLMNPQRSTUVWXYZ", 3)}${pick("abcdefghjkmnpqrstuvwxyz", 3)}${pick("23456789", 4)}`;
  const { error } = await db.auth.admin.updateUserById(studentId, { password, user_metadata: { ...meta, login_sent: true } });
  if (error) { console.error("login details", error); return false; }
  await sendEmail(user.email, "Your Arka Infotech student login", [
    `Hi ${meta.full_name || "there"},`,
    "Your student portal is ready. Use these details to sign in:",
    `Portal: ${siteUrl()}/login`,
    `Email (your username): ${user.email}`,
    `Temporary password: ${password}`,
    "Treat this like cash: don't forward this email or share your password. After you sign in, change it from Profile → Change password.",
    "Your enrolled courses are in the portal. If part of the fee is still due, the course shows as locked with the amount left and a Pay now button.",
  ], { label: "Open the portal", url: `${siteUrl()}/login` });
  return true;
}

// Courses a student has part-paid (through /enrol or a counsellor's link): locked until the rest is paid.
export async function lockedCourses(studentId: string) {
  const db = createAdminClient();
  const { data: pays } = await db.from("payments").select("link_code").eq("student_id", studentId).eq("status", "paid").not("link_code", "is", null);
  const codes = [...new Set((pays ?? []).map((p) => p.link_code!))];
  if (!codes.length) return [];
  const { data: links } = await db.from("registration_links").select("code, fee, course_ids, due_on, payment_id, cancelled").in("code", codes).is("payment_id", null).eq("cancelled", false);
  const out = [];
  for (const l of links ?? []) {
    const paid = await linkPaid(l.code);
    if (paid >= l.fee) continue;
    const { data: cs } = await db.from("courses").select("title, slug, image_url").in("id", l.course_ids);
    out.push({ code: l.code, fee: l.fee, paid, balance: l.fee - paid, due: l.due_on, courses: cs ?? [] });
  }
  return out;
}
