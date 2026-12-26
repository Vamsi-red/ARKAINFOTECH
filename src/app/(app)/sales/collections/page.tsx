import type { Metadata } from "next";
import { myTree, requireLeads } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { siteUrl } from "@/lib/email";
import { logCash } from "@/app/actions/sales";
import { Flash, PageTitle, Stat, paise, when } from "@/components/app/ui";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Collections" };
const BUCKETS = [["Overdue 30+ days", 31, 1e9], ["Overdue 8–30 days", 8, 30], ["Overdue up to 7 days", 1, 7], ["Due in the next 7 days", -7, 0], ["Later", -1e9, -8]] as const;

// Balances owed by my students (leaders: their whole team's), oldest first, with reminders, pay links and cash logging.
export default async function Collections({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { profile, isLead } = await requireLeads("/sales");
  const sp = await searchParams;
  let q = (await createClient()).from("enquiries").select("student_id, owner_id").not("student_id", "is", null);
  q = isLead ? q.in("owner_id", (await myTree(false)) ?? []) : q.eq("owner_id", profile.id);
  const { data: mine } = await q.limit(2000);
  const ids = [...new Set((mine ?? []).map((m) => m.student_id!))];
  const db = createAdminClient();
  const [{ data: dues }, { data: people }, { data: logs }] = ids.length ? await Promise.all([
    db.from("instalments").select("id, student_id, course_id, amount, due_on, note, courses(title)").in("student_id", ids).is("payment_id", null).order("due_on"),
    db.from("profiles").select("id, full_name, phone").in("id", ids),
    db.from("cash_logs").select("id, student_id, amount, method, status, created_at").eq("logged_by", profile.id).order("created_at", { ascending: false }).limit(20),
  ]) : [{ data: [] }, { data: [] }, { data: [] }];
  const today = Date.parse(todayIST());
  const late = (d: string) => Math.round((today - Date.parse(d)) / 864e5);
  const who = (id: string) => people?.find((p) => p.id === id);
  const total = (dues ?? []).reduce((a, d) => a + d.amount, 0), overdue = (dues ?? []).filter((d) => late(d.due_on) > 0);
  return (
    <>
      <PageTitle title="Collections" sub={isLead ? "Balances owed by your team's students." : "Balances owed by your students. Cash or UPI you collect counts once an admin confirms it."} />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <Stat label="Still to collect" value={paise(total)} hint={`${dues?.length ?? 0} due${dues?.length === 1 ? "" : "s"}`} />
        <Stat label="Overdue" value={paise(overdue.reduce((a, d) => a + d.amount, 0))} hint={`${overdue.length} due${overdue.length === 1 ? "" : "s"}`} />
        <Stat label="Waiting for admin" value={(logs ?? []).filter((l) => l.status === "pending").length} hint="cash / UPI you logged" />
      </div>
      {BUCKETS.map(([label, min, max]) => {
        const rows = (dues ?? []).filter((d) => { const n = late(d.due_on); return n >= min && n <= max; });
        if (!rows.length) return null;
        return (
          <section key={label} className="card mb-6 p-0"><h2 className="px-5 pt-5 font-bold text-navy">{label} <span className="font-normal text-slate-500">· {paise(rows.reduce((a, d) => a + d.amount, 0))}</span></h2>
            <ul className="mt-2 divide-y divide-line">{rows.map((d) => {
              const p = who(d.student_id), code = d.note?.match(/^Balance · link ([A-Z0-9]+)$/)?.[1];
              const pay = code ? `${siteUrl()}/enrol/${code}` : "";
              const text = `Hi ${p?.full_name || "there"}, a friendly reminder that your ${d.courses?.title} fee of ${paise(d.amount)} is due${late(d.due_on) > 0 ? " (it was due on " + d.due_on + ")" : " on " + d.due_on}.${pay ? ` Pay securely here: ${pay}` : " Reply here once paid and we'll send your receipt."} Thank you!`;
              const wa = p?.phone ? `https://wa.me/${p.phone.replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91")}?text=${encodeURIComponent(text)}` : "";
              return <li key={d.id} className="space-y-2 px-5 py-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold text-navy">{p?.full_name ?? "Student"} · {paise(d.amount)}</p>
                  <p className="text-slate-500">{d.courses?.title} · due {dayLabel(d.due_on)}{late(d.due_on) > 0 ? <b className="text-red-600"> · {late(d.due_on)} days late</b> : null}</p></div>
                  <div className="flex flex-wrap gap-3">{wa ? <a className="font-semibold text-emerald-700 underline" href={wa} target="_blank" rel="noopener">Remind on WhatsApp</a> : null}
                    {pay ? <span className="select-all font-mono text-xs text-slate-600">{pay}</span> : null}</div></div>
                <details><summary className="cursor-pointer text-brand-600 underline">Collected it in person?</summary>
                  <form action={logCash} className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                    <input type="hidden" name="student_id" value={d.student_id} /><input type="hidden" name="course_id" value={d.course_id} /><input type="hidden" name="instalment_id" value={d.id} />
                    <input className="input" name="amount" type="number" min={1} step="0.01" required defaultValue={d.amount / 100} aria-label="Amount (₹)" />
                    <select className="input" name="method" defaultValue="upi" aria-label="Method"><option value="upi">UPI</option><option value="cash">Cash</option><option value="bank">Bank transfer</option><option value="card">Card</option><option value="other">Other</option></select>
                    <input className="input" name="reference" maxLength={120} placeholder="UTR / reference" aria-label="Reference" />
                    <button className="btn">Log for confirmation</button>
                  </form></details>
              </li>;
            })}</ul></section>
        );
      })}
      {!dues?.length ? <p className="card muted text-center">No balances due.</p> : null}
      {logs?.length ? <section className="card p-0"><h2 className="px-5 pt-5 font-bold text-navy">Payments you logged</h2>
        <ul className="mt-2 divide-y divide-line text-sm">{logs.map((l) => <li key={l.id} className="flex justify-between gap-3 px-5 py-2.5"><span>{who(l.student_id)?.full_name ?? "Student"} · {paise(l.amount)} · {l.method}</span>
          <span className={l.status === "confirmed" ? "text-emerald-700" : l.status === "rejected" ? "text-red-600" : "text-amber-700"}>{l.status === "pending" ? "Waiting for admin" : l.status} · {when(l.created_at)}</span></li>)}</ul></section> : null}
    </>
  );
}
