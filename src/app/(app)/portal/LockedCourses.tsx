import type { lockedCourses } from "@/lib/register";
import { paise } from "@/components/app/ui";

// Part-paid courses: shown with what's left to pay; they open once the full fee is in.
export default function LockedCourses({ locked }: { locked: Awaited<ReturnType<typeof lockedCourses>> }) {
  if (!locked.length) return null;
  return (
    <div className="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{locked.map((l) => (
      <div key={l.code} className="card overflow-hidden p-0 ring-amber-300">
        {l.courses[0]?.image_url ? <img src={l.courses[0].image_url.replace(/w=\d+/, "w=700")} alt="" className="aspect-[16/9] w-full object-cover opacity-60 grayscale" /> : null}
        <div className="p-5">
          <p className="pill bg-amber-50 text-amber-800">Locked: fee due</p>
          <p className="mt-2 font-semibold text-navy">{l.courses.map((c) => c.title).join(", ")}</p>
          <p className="muted mt-1">Paid {paise(l.paid)} of {paise(l.fee)}{l.due ? ` · due by ${l.due}` : ""}</p>
          <div className="mt-3 h-2 rounded-full bg-mist" role="progressbar" aria-valuenow={Math.round((l.paid / l.fee) * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Fee paid"><div className="h-2 rounded-full bg-amber-500" style={{ width: `${Math.round((l.paid / l.fee) * 100)}%` }} /></div>
          <p className="mt-3 text-sm"><b className="text-navy">{paise(l.balance)}</b> left to unlock (+ 9% CGST + 9% SGST)</p>
          <a className="btn mt-3 w-full" href={`/enrol/${l.code}`}>Pay now to unlock</a>
        </div>
      </div>
    ))}</div>
  );
}
