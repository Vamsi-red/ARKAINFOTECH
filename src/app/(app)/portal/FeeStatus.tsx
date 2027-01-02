import { feeLinks } from "@/lib/register";
import { paise } from "@/components/app/ui";

// An agreed fee not fully paid: what's paid and what's left. A new registration's course opens once it's all paid;
// students who already had the course (their fee set later on Operations > Student fees) keep it while they pay.
export default async function FeeStatus({ studentId }: { studentId: string }) {
  const locked = (await feeLinks(studentId)).filter((l) => !l.open);
  return locked.map((l) => (
    <section key={l.code} className="card mb-6 border-l-4 border-amber-400">
      <h2 className="font-bold text-navy">{l.titles.join(", ")}</h2>
      <p className="mt-1 text-sm text-slate-700">{l.enrolled ? <>Your agreed course fee is <b>{paise(l.fee)}</b>. You&apos;ve paid {paise(l.paid)}, and {paise(l.balance)} is still to pay.</>
        : <>Your registration is confirmed! Your agreed course fee is <b>{paise(l.fee)}</b>. Complete the remaining payment to unlock your course access.</>}</p>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
        {([["Original course price", paise(l.list)], ["Your agreed course price", paise(l.fee)], ["Amount paid", paise(l.paid)], ["Remaining balance", paise(l.balance)], ["Course access", l.enrolled ? "Open" : "Locked"]] as const).map(([k, v]) => (
          <div key={k} className="rounded-lg bg-mist px-3 py-2"><dt className="text-xs text-slate-500">{k}</dt><dd className={`font-bold ${v === "Locked" ? "text-amber-800" : v === "Open" ? "text-emerald-700" : "text-navy"}`}>{v}</dd></div>))}
      </dl>
      <div className="mt-3 flex flex-wrap items-center gap-3"><a className="btn" href={`/enrol/${l.code}`}>Pay the remaining {paise(l.balance)}</a>
        <span className="muted text-xs">Amounts are before GST: 9% CGST + 9% SGST is added to each payment.</span></div>
    </section>));
}
