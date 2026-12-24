import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { allRows, PAY_METHODS, monthLabel } from "@/lib/accounts";
import { Stat, paise } from "@/components/app/ui";
import Bars from "./Bars";

const istDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const change = (now: number, before: number) => (before ? `${now >= before ? "+" : "−"}${Math.abs(Math.round(((now - before) / before) * 100))}%` : null);

// Money in, money back and what's left, by month, track, mode, payment method and course. Refunds count on the day they were paid out.
// ponytail: a multi-course payment (/enrol) counts under its first course.
export default async function Revenue({ sb, d, from }: { sb: SupabaseClient<Database>; d: string; from: string }) {
  const prevFrom = d === "all" ? null : new Date(Date.parse(from) - Number(d) * 864e5).toISOString(); // the same number of days before
  const year = new Date(); year.setDate(1); year.setMonth(year.getMonth() - 11);
  const earliest = [from, prevFrom ?? from, year.toISOString()].sort()[0];
  const [pays, refunds, { data: courses }, { data: tracks }] = await Promise.all([
    allRows((a, b) => sb.from("payments").select("amount, gst_amount, list_amount, paid_at, provider, method, course_id").in("status", ["paid", "refunded"]).gte("paid_at", earliest).order("id").range(a, b)),
    allRows((a, b) => sb.from("refunds").select("amount, paid_on, payments(course_id)").eq("status", "paid").gte("paid_on", istDay(earliest)).order("id").range(a, b)),
    sb.from("courses").select("id, title, track, mode").order("sort_order"),
    sb.from("tracks").select("slug, name").order("sort_order"),
  ]);
  const fromDay = istDay(from), prevDay = prevFrom ? istDay(prevFrom) : null;
  const P = pays.filter((p) => p.paid_at! >= from), R = refunds.filter((r) => r.paid_on! >= fromDay);
  const sum = (xs: { amount: number }[]) => xs.reduce((a, x) => a + x.amount, 0);
  const collected = sum(P), refunded = sum(R), gst = P.reduce((a, p) => a + p.gst_amount, 0);
  const discounts = P.reduce((a, p) => a + Math.max(0, (p.list_amount ?? p.amount) - p.amount), 0);
  const before = prevFrom ? sum(pays.filter((p) => p.paid_at! >= prevFrom && p.paid_at! < from)) - sum(refunds.filter((r) => r.paid_on! >= prevDay! && r.paid_on! < fromDay)) : 0;
  const net = collected - refunded, delta = prevFrom ? change(net, before) : null;

  const course = (id: string | null) => (courses ?? []).find((c) => c.id === id);
  const months = Array.from({ length: 12 }, (_, i) => { const t = new Date(year); t.setMonth(t.getMonth() + i); return istDay(t.toISOString()).slice(0, 7); });
  const byMonth = months.map((m) => {
    const inn = sum(pays.filter((p) => istDay(p.paid_at!).startsWith(m))), out = sum(refunds.filter((r) => r.paid_on!.startsWith(m)));
    return { label: monthLabel(m), value: inn - out, text: paise(inn - out), sub: out ? `${paise(out)} refunded` : undefined };
  });
  // net per group: payments in the group minus refunds of payments in the group
  const group = (key: (courseId: string | null) => string) => {
    const m = new Map<string, number>();
    for (const p of P) m.set(key(p.course_id), (m.get(key(p.course_id)) ?? 0) + p.amount);
    for (const r of R) { const k = key(r.payments?.course_id ?? null); m.set(k, (m.get(k) ?? 0) - r.amount); }
    return [...m].filter(([, v]) => v).sort((a, b) => b[1] - a[1]).map(([label, v]) => ({ label, value: v, text: paise(v) }));
  };
  const byTrack = group((id) => (tracks ?? []).find((t) => t.slug === course(id)?.track)?.name ?? "Other");
  const byMode = group((id) => course(id)?.mode ?? "Other");
  const byMethod = (() => { const m = new Map<string, number>(); for (const p of P) { const k = p.provider === "manual" ? PAY_METHODS[p.method as keyof typeof PAY_METHODS] ?? "Other" : "Online (Razorpay)"; m.set(k, (m.get(k) ?? 0) + p.amount); }
    return [...m].sort((a, b) => b[1] - a[1]).map(([label, v]) => ({ label, value: v, text: paise(v), sub: collected ? `${Math.round((v / collected) * 100)}%` : undefined })); })();
  const rows = (courses ?? []).map((c) => {
    const xs = P.filter((p) => p.course_id === c.id), back = sum(R.filter((r) => r.payments?.course_id === c.id)), got = sum(xs);
    return { c, n: xs.length, got, back, off: xs.reduce((a, p) => a + Math.max(0, (p.list_amount ?? p.amount) - p.amount), 0) };
  }).filter((r) => r.n || r.back).sort((a, b) => b.got - b.back - (a.got - a.back));
  return (
    <>
      <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Collected" value={paise(collected)} hint={`${P.length} payment${P.length === 1 ? "" : "s"}${gst ? ` · ${paise(gst)} GST` : ""}`} />
        <Stat label="Refunded" value={paise(refunded)} hint={`${R.length} refund${R.length === 1 ? "" : "s"} paid out`} />
        <Stat label="Net revenue" value={paise(net)} hint={delta ? `${delta} vs the ${d === "365" ? "12 months" : `${d} days`} before (${paise(before)})` : "Collected minus refunds"} />
        <Stat label="Average sale" value={P.length ? paise(Math.round(collected / P.length)) : "-"} hint={discounts ? `${paise(discounts)} given in discounts` : "No discounts given"} />
      </div>
      <section className="card mb-6"><h2 className="mb-4 font-bold text-navy">Net revenue by month <span className="font-normal text-slate-500">(last 12 months)</span></h2><Bars rows={byMonth} /></section>
      <div className="mb-6 grid gap-6 xl:grid-cols-3">
        <section className="card"><h2 className="mb-4 font-bold text-navy">By track</h2>{byTrack.length ? <Bars rows={byTrack} /> : <p className="muted">No sales in this period.</p>}</section>
        <section className="card"><h2 className="mb-4 font-bold text-navy">By mode</h2>{byMode.length ? <Bars rows={byMode} /> : <p className="muted">No sales in this period.</p>}</section>
        <section className="card"><h2 className="mb-4 font-bold text-navy">How students paid</h2>{byMethod.length ? <Bars rows={byMethod} /> : <p className="muted">No payments in this period.</p>}</section>
      </div>
      <section className="card overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">By course</h2>
        {rows.length ? <table className="table mt-2"><thead><tr><th>Course</th><th>Sales</th><th>Collected</th><th>Discounts</th><th>Refunded</th><th>Net</th><th>Average sale</th></tr></thead>
          <tbody>{rows.map(({ c, n, got, back, off }) => <tr key={c.id}><td>{c.title}</td><td>{n}</td><td>{paise(got)}</td><td>{off ? paise(off) : "-"}</td><td>{back ? paise(back) : "-"}</td><td className="font-semibold">{paise(got - back)}</td><td>{n ? paise(Math.round(got / n)) : "-"}</td></tr>)}</tbody></table>
          : <p className="muted p-5">No sales in this period.</p>}
        <p className="muted px-5 pb-5 text-xs">Amounts include GST where it was charged. Refunds count in the period they were paid out. For the financial year, expenses and GST by month, see Accounts.</p>
      </section>
    </>
  );
}
