import type { Metadata } from "next";
import { requireLeads } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRules, isMonth, monthOf, monthRange, monthStats } from "@/lib/sales-team";
import { PageTitle, Stat, paise, day } from "@/components/app/ui";

export const metadata: Metadata = { title: "My incentives" };

export default async function Incentives({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { profile } = await requireLeads("/sales");
  const sp = await searchParams;
  const month = isMonth(sp.month) ? sp.month : monthOf();
  const { from, to, label } = monthRange(month);
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); return monthOf(d); });
  const db = createAdminClient();
  const [[me], r, { data: pays }] = await Promise.all([
    monthStats(month, profile.id), getRules(),
    db.from("payments").select("id, amount, gst_amount, paid_at, provider, profiles!payments_student_id_fkey(full_name), courses(title)").eq("credited_to", profile.id).eq("status", "paid").or("fee_review.is.null,fee_review.neq.rejected").gte("paid_at", from).lt("paid_at", to).order("paid_at", { ascending: false }),
  ]);
  const c = me?.collected ?? 0, t = me?.targetRevenue ?? 0;
  const upTo = t ? Math.min(c, t) : c, above = t ? Math.max(0, c - t) : 0, extraEnrols = Math.max(0, (me?.enrols ?? 0) - r.per_enrol_after);
  return (
    <>
      <PageTitle title="My incentives" sub={`${label}. Collections count before GST, for payments from leads you own.`}>
        <form method="get" className="flex gap-2"><select className="input" name="month" defaultValue={month} aria-label="Month">{months.map((m) => <option key={m} value={m}>{monthRange(m).label}</option>)}</select><button className="btn-ghost">Show</button></form>
      </PageTitle>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label="Collected" value={paise(c)} hint={t ? `target ${paise(t)}` : "no target set"} />
        <Stat label="Enrolments" value={me?.enrols ?? 0} hint={me?.targetEnrols ? `target ${me.targetEnrols}` : undefined} />
        <Stat label="Incentive earned" value={paise(me?.incentive ?? 0)} />
        <Stat label="Paid out" value={me?.paidOut != null ? paise(me.paidOut) : "Not yet"} />
      </div>
      <section className="card mb-6 space-y-1.5 text-sm">
        <h2 className="mb-2 font-bold text-navy">How it&apos;s worked out</h2>
        <p className="flex justify-between"><span>{r.base_pct}% of {t ? "collections up to your target" : "collections"} ({paise(upTo)})</span><b>{paise(Math.round((upTo * r.base_pct) / 100))}</b></p>
        {t ? <p className="flex justify-between"><span>{r.bonus_pct}% of collections above your target ({paise(above)})</span><b>{paise(Math.round((above * r.bonus_pct) / 100))}</b></p> : null}
        {r.per_enrol ? <p className="flex justify-between"><span>₹{r.per_enrol.toLocaleString("en-IN")} per enrolment{r.per_enrol_after ? ` after the first ${r.per_enrol_after}` : ""} ({extraEnrols})</span><b>{paise(extraEnrols * r.per_enrol * 100)}</b></p> : null}
        <p className="flex justify-between border-t border-line pt-2 text-base"><span className="font-semibold">Total</span><b className="text-navy">{paise(me?.incentive ?? 0)}</b></p>
      </section>
      <div className="card overflow-x-auto p-0"><table className="table">
        <thead><tr><th>Paid on</th><th>Student</th><th>Course</th><th>How</th><th className="text-right">Counts (before GST)</th></tr></thead>
        <tbody>{(pays ?? []).map((p) => <tr key={p.id}><td>{day(p.paid_at)}</td><td>{p.profiles?.full_name}</td><td>{p.courses?.title}</td><td>{p.provider === "manual" ? "Cash / UPI" : "Online"}</td><td className="text-right">{paise(p.amount - p.gst_amount)}</td></tr>)}</tbody>
      </table>{!pays?.length ? <p className="muted p-6 text-center">No payments credited to you in {label} yet.</p> : null}</div>
    </>
  );
}
