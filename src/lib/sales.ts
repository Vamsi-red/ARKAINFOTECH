import "server-only";
import { createAdminClient } from "./supabase/admin";
import type { Tables } from "./database.types";

export type Batch = Tables<"batches"> & { seats_left: number | null };
export type Coupon = Tables<"coupons">;

const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

// Upcoming published batches for a course, with seats left (null = unlimited).
export async function upcomingBatches(courseId: string): Promise<Batch[]> {
  const db = createAdminClient();
  const { data } = await db.from("batches").select("*").eq("course_id", courseId).eq("published", true).gte("starts_on", todayIST()).order("starts_on");
  return Promise.all((data ?? []).map(async (b) => {
    if (!b.seats) return { ...b, seats_left: null };
    const { data: taken } = await db.rpc("seats_taken", { b: b.id });
    return { ...b, seats_left: Math.max(0, b.seats - (taken ?? 0)) };
  }));
}

export const batchLabel = (b: Pick<Batch, "name" | "starts_on">) =>
  `${b.name} · starts ${new Date(b.starts_on + "T00:00:00+05:30").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}`;

export const normaliseCode = (c: string) => c.trim().toUpperCase().replace(/\s+/g, "");

export type Quote = { ok: true; listPaise: number; finalPaise: number; discountPaise: number; coupon: Coupon | null } | { ok: false; error: string };

// Price for a course with an optional coupon. Always computed on the server from the database.
export async function quote(course: { id: string; fee: number }, rawCode?: string | null, buyerId?: string | null): Promise<Quote> {
  const listPaise = course.fee * 100;
  const code = rawCode ? normaliseCode(rawCode) : "";
  if (!code) return { ok: true, listPaise, finalPaise: listPaise, discountPaise: 0, coupon: null };
  const db = createAdminClient();
  const { data: c } = await db.from("coupons").select("*").eq("code", code).maybeSingle();
  if (!c || !c.active) return { ok: false, error: "That code isn't valid." };
  if (c.referrer_id && c.referrer_id === buyerId) return { ok: false, error: "That's your own referral code: share it with friends instead." };
  if (c.expires_at && new Date(c.expires_at) < new Date()) return { ok: false, error: "That code has expired." };
  if (c.course_id && c.course_id !== course.id) return { ok: false, error: "That code isn't valid for this course." };
  if (c.max_uses) {
    const { count } = await db.from("payments").select("id", { count: "exact", head: true }).eq("coupon_id", c.id).eq("status", "paid");
    if ((count ?? 0) >= c.max_uses) return { ok: false, error: "That code has been fully used." };
  }
  const discountPaise = Math.min(listPaise, c.kind === "percent" ? Math.round((listPaise * c.value) / 100) : c.value * 100);
  const finalPaise = listPaise - discountPaise;
  if (finalPaise < 100) return { ok: false, error: "That code can't bring the price below ₹1. Ask Arka to enrol you directly." };
  return { ok: true, listPaise, finalPaise, discountPaise, coupon: c };
}

// Upcoming published batches across all published courses (home page + manager overview).
export async function allUpcomingBatches(limit = 50) {
  const db = createAdminClient();
  const { data } = await db.from("batches").select("*, courses!inner(title, slug, fee, mode, published, track)")
    .eq("published", true).eq("courses.published", true).gte("starts_on", todayIST()).order("starts_on").limit(limit);
  return Promise.all((data ?? []).map(async (b) => {
    if (!b.seats) return { ...b, seats_left: null as number | null };
    const { data: taken } = await db.rpc("seats_taken", { b: b.id });
    return { ...b, seats_left: Math.max(0, b.seats - (taken ?? 0)) as number | null };
  }));
}
