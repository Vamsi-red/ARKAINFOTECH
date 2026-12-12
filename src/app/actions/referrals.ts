"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminWrite } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const back = (msg: string, kind = "ok"): never => redirect(`/admin/referrals?${kind}=${encodeURIComponent(msg)}`);

export async function saveReferralRule(form: FormData) {
  await requireAdminWrite();
  const discount = Math.round(Number(form.get("discount"))), reward = Math.round(Number(form.get("reward"))), enabled = form.get("enabled") === "on";
  if (!(discount >= 1 && discount <= 100000) || !(reward >= 0 && reward <= 100000)) back("Enter amounts in rupees.", "error");
  const sb = await createClient();
  await sb.from("admin_settings").upsert({ key: "referral", value: { enabled, discount, reward } });
  await sb.from("coupons").update({ value: discount, active: enabled }).not("referrer_id", "is", null); // existing codes follow the new rule
  revalidatePath("/portal");
  back(enabled ? `Referral programme on: friends get ₹${discount} off, referrers earn ₹${reward}.` : "Referral programme switched off (existing codes stop working).");
}

export async function markReferralPaid(form: FormData) {
  await requireAdminWrite();
  const ids = form.getAll("id").map(String).filter((v) => /^[0-9a-f-]{36}$/.test(v));
  if (ids.length) await (await createClient()).from("referrals").update({ status: "paid", paid_at: new Date().toISOString() }).in("id", ids).eq("status", "pending");
  back(`${ids.length} reward${ids.length === 1 ? "" : "s"} marked as paid.`);
}
