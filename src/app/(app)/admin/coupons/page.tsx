import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { deleteCoupon, saveCoupon } from "@/app/actions/admin";
import { Flash, PageTitle, Status, day, paise } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import Copy from "@/components/app/Copy";

export const metadata: Metadata = { title: "Coupons & referrals" };
const SITE = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3243";

type Coupon = { id: string; code: string; kind: string; value: number; course_id: string | null; referrer: string | null; max_uses: number | null; expires_at: string | null; description: string; active: boolean };

function CouponForm({ c, courses }: { c?: Coupon; courses: { id: string; title: string }[] }) {
  return (
    <form action={saveCoupon} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {c ? <input type="hidden" name="id" value={c.id} /> : null}
      <label className="block"><span className="label">Code</span><input className="input font-mono uppercase" name="code" defaultValue={c?.code} placeholder="ARKA10" required maxLength={30} /></label>
      <label className="block"><span className="label">Discount</span><div className="flex gap-2">
        <input className="input" name="value" type="number" min={1} defaultValue={c?.value ?? 10} required />
        <select className="input w-28" name="kind" aria-label="Discount type" defaultValue={c?.kind ?? "percent"}><option value="percent">%</option><option value="amount">₹ off</option></select></div></label>
      <label className="block"><span className="label">Course</span><select className="input" name="course_id" defaultValue={c?.course_id ?? ""}><option value="">Any course</option>{courses.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></label>
      <label className="block"><span className="label">Referrer (optional)</span><input className="input" name="referrer" defaultValue={c?.referrer ?? ""} placeholder="e.g. Rahul (alumni)" /></label>
      <label className="block"><span className="label">Max uses (optional)</span><input className="input" name="max_uses" type="number" min={1} defaultValue={c?.max_uses ?? ""} placeholder="Unlimited" /></label>
      <label className="block"><span className="label">Expires (optional)</span><input className="input" name="expires_at" type="date" defaultValue={c?.expires_at?.slice(0, 10) ?? ""} /></label>
      <label className="block lg:col-span-2"><span className="label">Note shown to the student</span><input className="input" name="description" defaultValue={c?.description} placeholder="e.g. Diwali offer" maxLength={120} /></label>
      <div className="flex items-center gap-4 lg:col-span-4">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={c?.active ?? true} /> Active</label>
        <button className="btn">{c ? "Save" : "Create code"}</button>
      </div>
    </form>
  );
}

export default async function Coupons({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; q?: string; status?: string }> }) {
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
  const now = new Date();
  const state = (c: Coupon) => (!c.active ? "off" : c.expires_at && new Date(c.expires_at) < now ? "expired" : "active"); // the same expiry check as checkout
  const courseOf = (c: Coupon) => (c.course_id ? courses?.find((x) => x.id === c.course_id) : undefined);
  // ponytail: filtered in memory; move to the query if codes run into thousands
  const q = (sp.q ?? "").trim().toLowerCase();
  const all = coupons ?? [];
  const shown = all.filter((c) => (!sp.status || state(c) === sp.status) &&
    (!q || [c.code, c.referrer, c.description, courseOf(c)?.title].some((t) => t?.toLowerCase().includes(q))));
  const cols = "lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.6fr)_5rem_minmax(0,1.3fr)_7.5rem_5rem_9rem] lg:gap-3";
  return (
    <>
      <PageTitle title="Coupons & referral codes" sub="Discount codes students enter at checkout. Give each referrer their own code to track who brings students." />
      <Flash ok={sp.ok} error={sp.error} />
      <details className="card mb-6" open={!all.length}><summary className="cursor-pointer font-semibold text-brand-600">+ Create a code</summary>
        <div className="mt-3"><CouponForm courses={courses ?? []} /></div></details>
      {all.length > 3 ? (
        <form method="get" className="mb-3 flex flex-wrap gap-2" role="search">
          <input className="input !h-10 min-w-56 flex-1" name="q" defaultValue={sp.q} placeholder="Search code, referrer, note or course" aria-label="Search codes" />
          <select className="input !h-10 w-auto" name="status" defaultValue={sp.status ?? ""} aria-label="Status"><option value="">Any status</option><option value="active">Active</option><option value="expired">Expired</option><option value="off">Off</option></select>
          <button className="btn-ghost !h-10">Filter</button>
          {sp.q || sp.status ? <a className="self-center text-sm text-slate-500 underline" href="/admin/coupons">Clear</a> : null}
        </form>
      ) : null}
      <div className="card p-0">
        <div className={`hidden border-b border-line bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-500 ${cols}`}>
          <span>Code ({shown.length}{shown.length < all.length ? ` of ${all.length}` : ""})</span><span>Discount</span><span>Uses</span><span>Sales · discount given</span><span>Expires</span><span>Status</span><span />
        </div>
        {shown.map((c) => {
          const st = stats(c.id), course = courseOf(c), s = state(c);
          return (
            <details key={c.id} className="group border-b border-slate-100 last:border-b-0">
              <summary className={`flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm hover:bg-slate-50 ${cols}`}>
                <span className="min-w-0">
                  <span className="rounded-md bg-navy px-2 py-0.5 font-mono text-xs font-bold text-white">{c.code}</span>
                  {c.referrer ? <span className="mt-1 block truncate text-xs text-violet-700">Referral · {c.referrer}</span> : null}
                </span>
                <span className="min-w-0 basis-full lg:basis-auto"><b className="text-navy">{c.kind === "percent" ? `${c.value}% off` : `₹${c.value} off`}</b><span className="block truncate text-xs text-slate-500">{course?.title ?? "Any course"}</span></span>
                <span>{st.uses}{c.max_uses ? ` / ${c.max_uses}` : ""}</span>
                <span className="text-slate-600">{paise(st.revenue)} · {paise(st.discount)}</span>
                <span className="whitespace-nowrap">{c.expires_at ? day(c.expires_at) : <span className="text-slate-400">Never</span>}</span>
                <span><Status s={s === "off" ? "closed" : s === "expired" ? "failed" : "active"} label={s} /></span>
                <span className="ml-auto flex items-center gap-3 lg:ml-0"><Copy text={`${SITE}/courses${course ? `/${course.slug}` : ""}?code=${c.code}`} /><span className="font-semibold text-brand-600 underline group-open:no-underline">Edit</span></span>
              </summary>
              <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-4">
                <CouponForm c={c} courses={courses ?? []} />
                <form action={deleteCoupon} className="mt-2"><input type="hidden" name="id" value={c.id} /><Confirm message={`Delete ${c.code}?`} className="text-sm text-red-600 underline">Delete</Confirm></form>
              </div>
            </details>
          );
        })}
        {!shown.length ? <p className="muted p-6 text-center">{all.length ? "No codes match. Clear the filters to see all." : "No codes yet. Create one above."}</p> : null}
      </div>
    </>
  );
}
