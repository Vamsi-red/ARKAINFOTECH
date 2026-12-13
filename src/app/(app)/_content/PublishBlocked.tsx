import { PUBLISH_CHECKS, type PublishKey } from "@/lib/publish-check";

// Pop-up when "Publish" is refused: every requirement with ✓ / ✗ and a link straight to the field to fix.
export default function PublishBlocked({ base, course, missing, closeHref, saved }: {
  base: string; course: { id: string; title: string }; missing: PublishKey[]; closeHref: string; saved?: boolean;
}) {
  if (!missing.length) return null;
  const edit = `${base}/courses/${course.id}`;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-navy/40 p-4" role="dialog" aria-modal="true" aria-labelledby="pb-title">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">{saved ? "Saved as a draft" : "Not published yet"}</p>
        <h2 id="pb-title" className="mt-1 text-xl font-bold text-navy">“{course.title}” needs {missing.length} more thing{missing.length === 1 ? "" : "s"}</h2>
        <p className="muted mt-1 text-sm">A course goes live only when all of these are done. Fix the ✗ items, then press Publish again.</p>
        <ul className="mt-4 space-y-2">{PUBLISH_CHECKS.map((c) => {
          const bad = missing.includes(c.key);
          return (
            <li key={c.key} className={`flex items-start gap-3 rounded-xl p-3 ${bad ? "bg-red-50" : "bg-emerald-50/60"}`}>
              <span aria-hidden="true" className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-sm font-bold text-white ${bad ? "bg-red-500" : "bg-emerald-600"}`}>{bad ? "✗" : "✓"}</span>
              <div className="min-w-0 flex-1">
                <p className={`font-semibold ${bad ? "text-red-800" : "text-emerald-800"}`}>{c.label}<span className="sr-only">{bad ? ": missing" : ": done"}</span></p>
                {bad ? <p className="text-sm text-slate-600">{c.how}</p> : null}
              </div>
              {bad ? <a className="btn shrink-0 !py-1.5 text-sm" href={`${edit}#${c.fix}`}>Fix →</a> : null}
            </li>
          );
        })}</ul>
        {missing.includes("trainer") ? <p className="muted mt-3 text-xs">Trainer profiles live on the <a className="underline" href={`${base}/trainers`}>Trainers</a> page; trainer accounts are picked on each batch.</p> : null}
        <div className="mt-5 flex justify-end"><a className="btn-ghost" href={closeHref}>Close</a></div>
      </div>
    </div>
  );
}
