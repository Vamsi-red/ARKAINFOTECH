import type { Metadata } from "next";
import { requireFinance } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";
import { monthLabel, nextMonthStart, PAY_METHODS } from "@/lib/accounts";
import { hours, trainerReport } from "@/lib/trainer-report";
import { payTrainer, saveTrainerRate } from "@/app/actions/books";
import { Flash, PageTitle, Stat, paise } from "@/components/app/ui";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Trainer pay" };
const prev = (m: string) => { const [y, mo] = m.split("-").map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`; };

// Trainers paid by the class: each batch's hourly rate, a month's held classes per trainer (from Start class and attendance),
// what that comes to, and paying it once the month is over (one Trainer payments expense).
export default async function TrainerPay({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; month?: string }> }) {
  await requireFinance();
  const sp = await searchParams, today = todayIST(), cur = today.slice(0, 7);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month ?? "") && sp.month! <= cur ? sp.month! : prev(cur), over = month < cur;
  const db = createAdminClient(); // role checked above
  const [rows, { data: paid }, { data: batches }, { data: rates }] = await Promise.all([
    trainerReport(`${month}-01T00:00:00+05:30`, `${nextMonthStart(month)}T00:00:00+05:30`),
    db.from("trainer_payouts").select("trainer_id, amount, paid_on, classes").eq("month", month),
    db.from("batches").select("id, name, ends_on, courses(title), profiles!batches_trainer_id_fkey(full_name, email)").not("trainer_id", "is", null).or(`ends_on.is.null,ends_on.gte.${month}-01`).order("starts_on", { ascending: false }),
    db.from("trainer_rates").select("batch_id, rate"),
  ]);
  const out = (id: string) => (paid ?? []).find((p) => p.trainer_id === id);
  const toPay = rows.filter((r) => r.pay && !out(r.id)).reduce((a, r) => a + r.pay, 0), done = (paid ?? []).reduce((a, p) => a + p.amount, 0);
  const mon = <input type="hidden" name="month" value={month} />;
  return (
    <>
      <PageTitle title="Trainer pay" sub="Trainers paid by the class: held classes (started, or attendance taken) × the batch's hourly rate. Pay a month once it's over." />
      <Flash ok={sp.ok} error={sp.error} />
      <nav className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <a className="btn-ghost !py-1.5" href={`?month=${prev(month)}`}>← {monthLabel(prev(month))}</a>
        <b className="px-2 text-navy">{monthLabel(month)}{over ? "" : " (so far)"}</b>
        {month < cur ? <a className="btn-ghost !py-1.5" href={`?month=${nextMonthStart(month).slice(0, 7)}`}>{monthLabel(nextMonthStart(month).slice(0, 7))} →</a> : null}
      </nav>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label={over ? "To pay" : "Earned so far"} value={paise(toPay)} hint={`${rows.filter((r) => r.pay && !out(r.id)).length} trainer${rows.filter((r) => r.pay && !out(r.id)).length === 1 ? "" : "s"}`} />
        <Stat label="Paid" value={paise(done)} hint={`${paid?.length ?? 0} payment${paid?.length === 1 ? "" : "s"}`} />
        <Stat label="Classes held" value={rows.reduce((a, r) => a + r.held, 0)} hint={hours(rows.reduce((a, r) => a + r.minutes, 0))} />
      </div>

      <section className="card mb-6 overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">Trainers · {monthLabel(month)}</h2>
        {rows.length ? <table className="table mt-2"><thead><tr><th>Trainer</th><th>Held</th><th>Hours</th><th>Late · not started · cancelled</th><th>Pay</th><th>{over ? "Payment" : ""}</th></tr></thead>
          <tbody>{rows.map((r) => { const p = out(r.id); return (
            <tr key={r.id} className="align-top"><td><p className="font-semibold">{r.name}</p>
              <details className="text-xs"><summary className="muted cursor-pointer">{r.list.length} class{r.list.length === 1 ? "" : "es"}</summary>
                <ul className="mt-1 space-y-0.5">{r.list.map((c) => <li key={c.id}>{new Date(c.starts_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · {c.batch} · {c.minutes} min · <b>{c.mark === "on_time" ? "on time" : c.mark === "late" ? `${c.late} min late` : c.mark === "held" ? "held" : c.mark === "missed" ? "not started" : c.mark === "cancelled" ? `cancelled${c.reason ? `: ${c.reason}` : ""}` : "upcoming"}</b>{c.rate ? "" : " · no rate"}</li>)}</ul></details></td>
              <td>{r.held}</td><td>{hours(r.minutes)}</td><td>{r.late} · {r.missed ? <span className="font-semibold text-red-600">{r.missed}</span> : 0} · {r.cancelled}</td>
              <td><b>{r.pay ? paise(r.pay) : "-"}</b>{r.unrated ? <p className="text-xs text-amber-700">{r.unrated} held without a rate</p> : null}</td>
              <td>{p ? <span className="pill bg-emerald-50 text-emerald-700">Paid {paise(p.amount)} on {dayLabel(p.paid_on)}</span>
                : over && r.pay ? <form action={payTrainer} className="flex flex-wrap items-center gap-2">{mon}<input type="hidden" name="trainer_id" value={r.id} />
                  <select className="input !w-auto !py-1.5 text-sm" name="paid_via" defaultValue="bank" aria-label="Paid by">{Object.entries(PAY_METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  <input className="input !w-28 !py-1.5 text-sm" name="reference" placeholder="Reference" aria-label="Reference" maxLength={120} />
                  <input className="input !w-auto !py-1.5 text-sm" type="date" name="paid_on" defaultValue={today} max={today} aria-label="Paid on" />
                  <button className="btn !py-2">Record payment</button></form> : null}</td>
            </tr>); })}</tbody></table> : <p className="muted p-5">No classes with a trainer in {monthLabel(month)}.</p>}
        <p className="muted px-5 pb-5 text-xs">Late = started more than 10 minutes after the start time. Not started = no Start and no attendance: not paid. Salaried trainers are paid through HR → Payroll; leave their batches without a rate.</p>
      </section>

      <section id="rates" className="card scroll-mt-6 overflow-x-auto p-0"><h2 className="px-5 pt-5 font-bold text-navy">Hourly rates</h2>
        <p className="muted px-5 text-sm">Per batch, for its trainer. Empty = not paid by the class. A change applies to every class of the month you pay.</p>
        {batches?.length ? <table className="table mt-2"><thead><tr><th>Batch</th><th>Trainer</th><th>₹ an hour</th></tr></thead>
          <tbody>{batches.map((b) => { const r = (rates ?? []).find((x) => x.batch_id === b.id); return <tr key={b.id}><td><p className="font-semibold">{b.name}</p><p className="muted text-xs">{b.courses?.title}{b.ends_on ? ` · ends ${dayLabel(b.ends_on)}` : ""}</p></td>
            <td>{b.profiles?.full_name || b.profiles?.email}</td>
            <td><form action={saveTrainerRate} className="flex items-center gap-2">{mon}<input type="hidden" name="batch_id" value={b.id} />
              <input className="input !w-28 !py-1.5" name="rate" inputMode="decimal" defaultValue={r ? r.rate / 100 : ""} placeholder="e.g. 800" aria-label={`Hourly rate for ${b.name}`} />
              <button className="btn-ghost !py-1.5">Save</button></form></td></tr>; })}</tbody></table> : <p className="muted p-5">No batches with a trainer.</p>}
      </section>
    </>
  );
}
