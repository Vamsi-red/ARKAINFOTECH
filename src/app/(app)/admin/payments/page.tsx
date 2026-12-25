import { receiptWhatsApp } from "@/lib/templates";
import { siteUrl } from "@/lib/email";
import type { Metadata } from "next";
import { requireFinance } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageTitle, Stat, Status, paise, when, Downloads } from "@/components/app/ui";
import WhatsAppPicker from "@/components/app/WhatsAppPicker";
import { messageContext } from "@/lib/messaging";

const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

export const metadata: Metadata = { title: "Payments" };
const STATUSES = ["created", "paid", "failed", "refunded"] as const;
type S = (typeof STATUSES)[number];

export default async function AdminPayments({ searchParams }: { searchParams: Promise<{ status?: string; from?: string; to?: string; q?: string }> }) {
  const { isAdmin } = await requireFinance(); // also /accounts/payments
  const sp = await searchParams;
  const sb = createAdminClient(); // Accounts reads payments too; the role is checked above
  let q = sb.from("payments").select("*, courses(title), profiles!payments_student_id_fkey(full_name, email, phone), coupons(code), batches(name)").order("created_at", { ascending: false }).limit(1000);
  if (sp.status && STATUSES.includes(sp.status as S)) q = q.eq("status", sp.status as S);
  if (sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from)) q = q.gte("created_at", `${sp.from}T00:00:00+05:30`);
  if (sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to)) q = q.lte("created_at", `${sp.to}T23:59:59+05:30`);
  const term = (sp.q ?? "").replace(/[%,()*\\]/g, " ").trim().slice(0, 80);
  if (term) q = q.or(`razorpay_order_id.ilike.%${term}%,razorpay_payment_id.ilike.%${term}%`);
  const { data } = await q;
  const rows = data ?? [];
  const paid = rows.filter((p) => p.status === "paid");
  const qs = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]).toString();
  // warmest leads: tried to pay (failed, or opened checkout 30+ min ago) and haven't paid for that course since
  const cutoff = minsAgo(30);
  const { data: tried } = !isAdmin ? { data: [] } : await sb.from("payments").select("id, student_id, course_id, amount, status, created_at, error_description, courses(title, slug), profiles!payments_student_id_fkey(full_name, phone, email)")
    .in("status", ["failed", "created"]).lt("created_at", cutoff).gte("created_at", minsAgo(30 * 24 * 60)).order("created_at", { ascending: false }).limit(200);
  const { data: paidPairs } = tried?.length ? await sb.from("payments").select("student_id, course_id").eq("status", "paid").in("student_id", tried.map((t) => t.student_id)) : { data: [] };
  const followUp = [...new Map((tried ?? []).filter((t) => !(paidPairs ?? []).some((p) => p.student_id === t.student_id && p.course_id === t.course_id)).map((t) => [`${t.student_id}:${t.course_id}`, t])).values()];
  const msg = await messageContext();
  return (
    <>
      <PageTitle title="Payments" sub="Every Razorpay order and its result."><div className="flex gap-2"><Downloads href={`/admin/payments/export${qs ? `?${qs}` : ""}`} label="Export CSV" /></div></PageTitle>
      {followUp.length ? (
        <section className="card mb-6 overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">Follow up today: tried to pay but didn&apos;t <span className="pill ml-1 bg-orange-50 text-orange-700">{followUp.length}</span></h2>
          <p className="muted px-5 text-sm">Failed payments and checkouts left open in the last 30 days, with no payment for that course since. These are your warmest leads.</p>
          <table className="table mt-2"><thead><tr><th>Student</th><th>Course</th><th>Amount</th><th>What happened</th><th></th></tr></thead>
            <tbody>{followUp.map((t) => (
              <tr key={t.id}><td><a className="font-semibold text-navy hover:underline" href={`/admin/students/${t.student_id}`}>{t.profiles?.full_name || t.profiles?.email}</a><p className="muted text-xs">{t.profiles?.phone ?? "no phone"}</p></td>
                <td>{t.courses?.title}</td><td>{paise(t.amount)}</td>
                <td><Status s={t.status === "failed" ? "failed" : "new"} label={t.status === "failed" ? "Payment failed" : "Left checkout"} /><p className="muted text-xs">{when(t.created_at)}{t.error_description ? ` · ${t.error_description}` : ""}</p></td>
                <td>{t.profiles?.phone ? <WhatsAppPicker compact phone={t.profiles.phone} templates={msg.templates} preferred="Fee details" vars={msg.vars({ name: t.profiles.full_name, courseId: t.course_id })} /> : null}</td></tr>
            ))}</tbody></table>
        </section>
      ) : null}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3">
        <Stat label="Collected (filtered)" value={paise(paid.reduce((a, p) => a + p.amount, 0))} hint={`${paid.length} successful payments${paid.some((p) => p.gst_amount) ? ` · GST ${paise(paid.reduce((a, p) => a + p.gst_amount, 0))}` : ""}`} />
        <Stat label="Failed" value={rows.filter((p) => p.status === "failed").length} />
        <Stat label="Pending / abandoned" value={rows.filter((p) => p.status === "created").length} hint="Checkout opened, not completed" />
      </div>
      <form className="card mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]" method="get">
        <input className="input" name="q" defaultValue={sp.q} placeholder="Razorpay order or payment ID" aria-label="Search" />
        <select className="input" name="status" defaultValue={sp.status ?? ""} aria-label="Status"><option value="">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{s === "created" ? "pending" : s}</option>)}</select>
        <input className="input" type="date" name="from" defaultValue={sp.from} aria-label="From" /><input className="input" type="date" name="to" defaultValue={sp.to} aria-label="To" />
        <button className="btn">Filter</button>
      </form>
      <div className="card overflow-x-auto p-0"><table className="table">
        <thead><tr><th>Date</th><th>Student</th><th>Course</th><th>Amount</th><th>Status</th><th>Method</th><th>Razorpay IDs</th></tr></thead>
        <tbody>{rows.map((p) => (
          <tr key={p.id}><td className="whitespace-nowrap">{when(p.created_at)}</td>
            <td>{isAdmin ? <a className="font-medium underline-offset-4 hover:underline" href={`/admin/students/${p.student_id}`}>{p.profiles?.full_name || p.profiles?.email}</a> : <span className="font-medium">{p.profiles?.full_name || p.profiles?.email}</span>}<p className="muted">{p.profiles?.phone}</p></td>
            <td>{p.courses?.title}{p.course_ids && p.course_ids.length > 1 ? <span className="muted"> +{p.course_ids.length - 1} more</span> : null}{p.batches ? <p className="muted">{p.batches.name}</p> : null}</td><td>{paise(p.amount)}{p.gst_amount ? <p className="text-xs text-slate-500">incl. GST {paise(p.gst_amount)}</p> : null}{p.coupons ? <p className="text-xs text-emerald-700">{p.coupons.code} · −{paise((p.list_amount ?? p.amount) - p.amount)}</p> : null}</td><td><Status s={p.status} />{p.status === "paid" ? <a className="mt-1 block text-xs text-slate-500 underline" href={`/accounts/refunds?payment=${p.id}`}>Refund</a> : null}{p.error_description ? <p className="mt-1 max-w-48 text-xs text-red-700">{p.error_description}</p> : null}</td>
            <td>{p.provider === "manual" ? `Manual · ${p.method ?? ""}` : p.method ?? "-"}</td><td className="font-mono text-xs">{p.provider === "manual" ? <p>{p.reference ?? "-"}</p> : <><p>{p.razorpay_order_id}</p><p className="text-slate-500">{p.razorpay_payment_id}</p></>}{p.receipt_no ? <><a className="mt-1 block font-sans text-brand-600 underline" href={`/receipt/${p.id}`} target="_blank" rel="noopener">ARKA-{p.receipt_no}</a>{p.status === "paid" && p.profiles?.phone ? <a className="mt-1 flex w-fit items-center gap-1 font-sans text-xs font-semibold text-emerald-700 underline" target="_blank" rel="noopener"
                href={receiptWhatsApp({ phone: p.profiles.phone, name: p.profiles.full_name, receiptNo: p.receipt_no, amountPaise: p.amount, course: p.courses?.title, site: siteUrl() })}><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2"/></svg> Send on WhatsApp</a> : null}</> : null}</td></tr>
        ))}</tbody></table>
        {!rows.length ? <p className="muted p-6 text-center">No payments match.</p> : null}</div>
    </>
  );
}
