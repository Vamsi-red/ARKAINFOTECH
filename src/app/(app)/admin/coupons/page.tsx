import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { deleteCoupon, saveCoupon } from "@/app/actions/admin";
import { Flash, PageTitle, Status, paise } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import CopyLink from "./CopyLink";

export const metadata: Metadata = { title: "Coupons & referrals" };
const SITE = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3243";

export default async function Coupons({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const sb = await createClient();
  const [{ data: coupons }, { data: courses }, { data: used }] = await Promise.all([
    sb.from("coupons").select("*").order("created_at", { ascending: false }),
    sb.from("courses").select("id, title, slug").order("sort_order"),
    sb.from("payments").select("coupon_id, amount, list_amount").eq("status", "paid").not("coupon_id", "is", null),
  ]);
  const stats = (id: string) => {
    const rows = (used ?? []).filter((u) => u.coupon_id === id);
    return { uses: rows.length, revenue: rows.reduce((a, r) => a + r.amount, 0), discount: rows.reduce((a, r) => a + ((r.list_amount ?? r.amount) - r.amount), 0) };
  };
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageTitle title="Coupons & referral codes" sub="Discount codes students enter at checkout. Give each referrer their own code to track who brings students." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="space-y-4">
        {[null, ...(coupons ?? [])].map((c) => {
          const st = c ? stats(c.id) : null;
          const course = c?.course_id ? courses?.find((x) => x.id === c.course_id) : null;
          const expired = !!c?.expires_at && c.expires_at.slice(0, 10) < today;
          return (
            <div key={c?.id ?? "new"} className="card">
              {c && st ? (
                <div className="mb-3 flex flex-wrap items-center gap-3">
                  <span className="rounded-lg bg-navy px-3 py-1 font-mono text-sm font-bold text-white">{c.code}</span>
                  <Status s={!c.active ? "closed" : expired ? "failed" : "active"} label={!c.active ? "off" : expired ? "expired" : "active"} />
                  {c.referrer ? <span className="pill bg-violet-50 text-violet-700">Referral · {c.referrer}</span> : null}
                  <span className="text-sm text-slate-600">{st.uses}{c.max_uses ? `/${c.max_uses}` : ""} uses · {paise(st.revenue)} sales · {paise(st.discount)} discount given</span>
                  <CopyLink url={`${SITE}/courses${course ? `/${course.slug}` : ""}?code=${c.code}`} />
                </div>
              ) : <p className="mb-3 font-semibold text-navy">Create a code</p>}
              <form action={saveCoupon} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {c ? <input type="hidden" name="id" value={c.id} /> : null}
                <label className="block"><span className="label">Code</span><input className="input font-mono uppercase" name="code" defaultValue={c?.code} placeholder="ARKA10" required maxLength={30} /></label>
                <label className="block"><span className="label">Discount</span><div className="flex gap-2">
                  <input className="input" name="value" type="number" min={1} defaultValue={c?.value ?? 10} required />
                  <select className="input w-28" name="kind" aria-label="Discount type" defaultValue={c?.kind ?? "percent"}><option value="percent">%</option><option value="amount">₹ off</option></select></div></label>
                <label className="block"><span className="label">Course</span><select className="input" name="course_id" defaultValue={c?.course_id ?? ""}><option value="">Any course</option>{(courses ?? []).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></label>
                <label className="block"><span className="label">Referrer (optional)</span><input className="input" name="referrer" defaultValue={c?.referrer ?? ""} placeholder="e.g. Rahul (alumni)" /></label>
                <label className="block"><span className="label">Max uses (optional)</span><input className="input" name="max_uses" type="number" min={1} defaultValue={c?.max_uses ?? ""} placeholder="Unlimited" /></label>
                <label className="block"><span className="label">Expires (optional)</span><input className="input" name="expires_at" type="date" defaultValue={c?.expires_at?.slice(0, 10) ?? ""} /></label>
                <label className="block lg:col-span-2"><span className="label">Note shown to the student</span><input className="input" name="description" defaultValue={c?.description} placeholder="e.g. Diwali offer" maxLength={120} /></label>
                <div className="flex items-center gap-4 lg:col-span-4">
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={c?.active ?? true} /> Active</label>
                  <button className="btn">{c ? "Save" : "Create code"}</button>
                </div>
              </form>
              {c ? <form action={deleteCoupon} className="mt-2"><input type="hidden" name="id" value={c.id} /><Confirm message={`Delete ${c.code}?`} className="text-sm text-red-600 underline">Delete</Confirm></form> : null}
            </div>
          );
        })}
      </div>
    </>
  );
}
