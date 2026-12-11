import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageTitle, Stat, Status, paise, when } from "@/components/app/ui";
import { findEnquiries } from "@/lib/enquiry-query";

export const metadata: Metadata = { title: "Admin dashboard" };
const daysAgo = (n: number) => new Date(Date.now() - n * 864e5).toISOString();

export default async function AdminHome() {
  const { profile } = await requireAdmin();
  const sb = await createClient();
  const d30 = daysAgo(30), d7 = daysAgo(7);
  const count = (q: PromiseLike<{ count: number | null }>) => q.then((r) => r.count ?? 0);
  const [students, students30, enquiries, enq7, newEnq, enrolments, paid, recentEnq, recentPay, byStatus, courses, overdue] = await Promise.all([
    count(sb.from("profiles").select("id", { count: "exact", head: true }).eq("role", "student")),
    count(sb.from("profiles").select("id", { count: "exact", head: true }).eq("role", "student").gte("created_at", d30)),
    count(sb.from("enquiries").select("id", { count: "exact", head: true })),
    count(sb.from("enquiries").select("id", { count: "exact", head: true }).gte("created_at", d7)),
    count(sb.from("enquiries").select("id", { count: "exact", head: true }).eq("status", "new")),
    count(sb.from("enrolments").select("id", { count: "exact", head: true }).eq("status", "active")),
    sb.from("payments").select("amount, paid_at, course_id").eq("status", "paid").then((r) => r.data ?? []),
    sb.from("enquiries").select("*, courses(title)").order("created_at", { ascending: false }).limit(6).then((r) => r.data ?? []),
    sb.from("payments").select("*, courses(title), profiles!payments_student_id_fkey(full_name, email)").order("created_at", { ascending: false }).limit(6).then((r) => r.data ?? []),
    sb.from("enquiries").select("status").then((r) => r.data ?? []),
    sb.from("courses").select("id, title, published").order("sort_order").then((r) => r.data ?? []),
    count(sb.from("enquiries").select("id", { count: "exact", head: true }).eq("status", "new").lt("created_at", daysAgo(1))),
  ]);
  const [dueLeads, sourceRows, paidSplit] = await Promise.all([
    findEnquiries({ due: "1" }, 8, profile.id),
    sb.from("enquiries").select("channel, status").gte("created_at", daysAgo(90)).then((r) => r.data ?? []),
    sb.from("payments").select("amount, provider").eq("status", "paid").gte("paid_at", d30).then((r) => r.data ?? []),
  ]);
  const manual30 = paidSplit.filter((p) => p.provider === "manual").reduce((a, p) => a + p.amount, 0);
  const sources = Object.entries(sourceRows.reduce<Record<string, { n: number; won: number }>>((acc, r) => {
    const k = r.channel ?? "unknown"; acc[k] ??= { n: 0, won: 0 }; acc[k].n++; if (r.status === "enrolled") acc[k].won++; return acc;
  }, {})).sort((a, b) => b[1].n - a[1].n);
  const revenue = paid.reduce((a, p) => a + p.amount, 0);
  const revenue30 = paid.filter((p) => p.paid_at && p.paid_at >= d30).reduce((a, p) => a + p.amount, 0);
  const statusCounts = ["new", "contacted", "interested", "enrolled", "closed"].map((s) => [s, byStatus.filter((e) => e.status === s).length] as const);
  const sales = courses.map((c) => ({ ...c, n: paid.filter((p) => p.course_id === c.id).length, amt: paid.filter((p) => p.course_id === c.id).reduce((a, p) => a + p.amount, 0) }));
  const maxN = Math.max(1, ...sales.map((s) => s.n));
  return (
    <>
      <PageTitle title="Dashboard" sub="Students, enquiries and sales at a glance." />
      <div className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Students" value={students} hint={`${students30} joined in the last 30 days`} />
        <Stat label="Leads" value={enquiries} hint={<><a className="font-semibold text-brand-600 underline" href="/admin/enquiries?view=list&status=new">{newEnq} new</a> · {enq7} this week{overdue ? <> · <b className="text-red-600">{overdue} waiting 24h+</b></> : null}</>} />
        <Stat label="Active enrolments" value={enrolments} />
        <Stat label="Revenue" value={paise(revenue)} hint={`${paise(revenue30)} in the last 30 days${manual30 ? ` (${paise(manual30)} manual)` : ""} · ${paid.length} payments`} />
      </div>
      <div className="mb-8 grid gap-6 xl:grid-cols-2">
        <section className="card p-0"><div className="flex items-center justify-between px-5 pt-5"><h2 className="font-bold text-navy">Follow up today</h2>
          <a className="text-sm text-brand-600 underline" href="/admin/enquiries?due=1">All due</a></div>
          {dueLeads.length ? <ul className="mt-2 divide-y divide-line">{dueLeads.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <div><a className="font-semibold text-navy hover:underline" href={`/admin/enquiries/${e.id}`}>{e.name}</a><p className="text-slate-500">{e.courses?.title ?? e.course_label ?? "General"} · {e.phone}</p></div>
              <span className="pill shrink-0 bg-red-50 text-red-700">{e.next_follow_up ?? "waiting 24h+"}</span></li>))}</ul>
            : <p className="muted px-5 pb-5 pt-2">Nothing due — every lead has been followed up 🎉</p>}
        </section>
        <section className="card"><h2 className="mb-3 font-bold text-navy">Leads by source <span className="font-normal text-slate-500">(last 90 days)</span></h2>
          {sources.length ? <table className="table"><thead><tr><th>Source</th><th>Leads</th><th>Became students</th><th>Conversion</th></tr></thead>
            <tbody>{sources.map(([k, v]) => <tr key={k}><td><a className="underline-offset-4 hover:underline" href={`/admin/enquiries?view=list&channel=${encodeURIComponent(k)}`}>{k}</a></td><td>{v.n}</td><td>{v.won}</td><td>{Math.round((v.won / v.n) * 100)}%</td></tr>)}</tbody></table>
            : <p className="muted">Lead sources appear here as enquiries come in.</p>}
        </section>
      </div>
      <div className="mb-8 grid gap-6 xl:grid-cols-2">
        <section className="card"><h2 className="mb-4 font-bold text-navy">Enquiry pipeline</h2>
          <div className="grid grid-cols-5 gap-2 text-center">{statusCounts.map(([s, n]) => (
            <a key={s} href={`/admin/enquiries?status=${s}`} className="rounded-xl bg-mist p-3 hover:ring-1 hover:ring-brand"><p className="text-2xl font-bold text-navy">{n}</p><p className="text-xs capitalize text-slate-500">{s}</p></a>))}</div></section>
        <section className="card"><h2 className="mb-4 font-bold text-navy">Sales by course</h2>
          <ul className="space-y-3">{sales.map((s) => (
            <li key={s.id}><div className="mb-1 flex justify-between text-sm"><span className="font-medium">{s.title}{s.published ? "" : " (unpublished)"}</span><span className="text-slate-500">{s.n} · {paise(s.amt)}</span></div>
              <div className="h-2 rounded-full bg-mist"><div className="h-2 rounded-full bg-brand" style={{ width: `${(s.n / maxN) * 100}%` }} /></div></li>))}</ul></section>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card overflow-x-auto p-0"><div className="flex items-center justify-between px-5 pt-5"><h2 className="font-bold text-navy">Latest enquiries</h2><a className="text-sm text-brand-600 underline" href="/admin/enquiries">All</a></div>
          <table className="table mt-2"><tbody>{recentEnq.map((e) => <tr key={e.id}><td><p className="font-medium">{e.name}</p><p className="muted">{e.phone}</p></td><td className="text-slate-600">{e.courses?.title ?? e.course_label ?? "—"}</td><td><Status s={e.status} /></td><td className="whitespace-nowrap text-slate-500">{when(e.created_at)}</td></tr>)}</tbody></table>
          {!recentEnq.length ? <p className="muted p-5">No enquiries yet.</p> : null}</section>
        <section className="card overflow-x-auto p-0"><div className="flex items-center justify-between px-5 pt-5"><h2 className="font-bold text-navy">Latest payments</h2><a className="text-sm text-brand-600 underline" href="/admin/payments">All</a></div>
          <table className="table mt-2"><tbody>{recentPay.map((p) => <tr key={p.id}><td><p className="font-medium">{p.profiles?.full_name || p.profiles?.email}</p><p className="muted">{p.courses?.title}</p></td><td>{paise(p.amount)}</td><td><Status s={p.status} /></td><td className="whitespace-nowrap text-slate-500">{when(p.created_at)}</td></tr>)}</tbody></table>
          {!recentPay.length ? <p className="muted p-5">No payments yet.</p> : null}</section>
      </div>
    </>
  );
}
