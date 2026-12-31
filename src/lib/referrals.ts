import "server-only";
import { randomInt } from "node:crypto";
import { createAdminClient } from "./supabase/admin";
import { siteUrl } from "./email";

export type ReferralRule = { enabled: boolean; discount: number; reward: number }; // rupees
export async function referralRule(): Promise<ReferralRule> {
  const { data } = await createAdminClient().from("admin_settings").select("value").eq("key", "referral").maybeSingle();
  const v = (data?.value ?? {}) as Partial<ReferralRule>;
  return { enabled: !!v.enabled, discount: Number(v.discount) || 500, reward: Number(v.reward) || 500 };
}

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
export const referralLink = (code: string) => `${siteUrl()}/courses?code=${code}`;
// The three steps, worded the same for students and admins.
export const referralSteps = (r: ReferralRule): [string, string][] => [
  ["Share your code or link", "Send it to friends who want to learn. The link opens our courses with your code already filled in."],
  ["Your friend joins", `They get ${rupees(r.discount)} off any course when they pay with your code, online or through our counsellor.`],
  ["You get your reward", `You earn ${rupees(r.reward)} for each friend who pays. Our team pays you by UPI, cash or a discount on your own fees.`],
];

// The student's own code (a coupon they own), created on first visit to "Refer a friend".
export async function referralCode(student: { id: string; full_name: string }, rule: ReferralRule) {
  const db = createAdminClient();
  const { data: have } = await db.from("coupons").select("code").eq("referrer_id", student.id).maybeSingle();
  if (have) return have.code;
  const stem = (student.full_name.split(/\s+/)[0] || "ARKA").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 10) || "ARKA";
  for (let i = 0; i < 5; i++) {
    const code = `${stem}${randomInt(1000, 10000)}`;
    const { error } = await db.from("coupons").insert({ code, kind: "amount", value: rule.discount, referrer_id: student.id, referrer: student.full_name || "Student", description: `Referred by ${student.full_name.split(" ")[0] || "a student"}` });
    if (!error) return code;
  }
  return null;
}

// Called when a payment is confirmed: if it used someone's referral code, they earn the reward (once per payment).
export async function creditReferral(paymentId: string) {
  const db = createAdminClient();
  const { data: p } = await db.from("payments").select("id, student_id, coupons(referrer_id)").eq("id", paymentId).maybeSingle();
  const ref = p?.coupons?.referrer_id;
  if (!p || !ref || ref === p.student_id) return;
  const rule = await referralRule();
  await db.from("referrals").upsert({ referrer_id: ref, referred_id: p.student_id, payment_id: p.id, reward: rule.reward * 100 }, { onConflict: "payment_id", ignoreDuplicates: true });
}
