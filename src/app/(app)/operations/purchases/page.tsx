import type { Metadata } from "next";
import { requireOps } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { decidePurchase } from "@/app/actions/operations";
import { PURCHASE_STATE, purchaseState } from "@/lib/ops";
import { niceDay } from "@/lib/hr";
import { approvalLimits, overLimit } from "@/lib/rules";
import { Flash, PageTitle, paise, when } from "@/components/app/ui";

export const metadata: Metadata = { title: "Purchases" };
const TABS = [["requested", "To approve"], ["to_buy", "Approved · to buy"], ["bought", "Bought"], ["closed", "Turned down or cancelled"]] as const;

// Purchase requests from the team: approve (Accounts then buys and records the expense) or turn down with a note.
export default async function Purchases({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; tab?: string }> }) {
  const { profile, isAdmin } = await requireOps();
  const sp = await searchParams, tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "requested";
  const db = createAdminClient(); // role checked above
  const [{ data }, lim] = await Promise.all([db.from("purchase_requests").select("*").order("created_at", { ascending: false }).limit(500), approvalLimits()]);
  const all = data ?? [], state = (p: (typeof all)[number]) => { const s = purchaseState(p); return s === "rejected" || s === "cancelled" ? "closed" : s; };
  const list = all.filter((p) => state(p) === tab).sort((a, b) => tab === "requested" ? a.created_at.localeCompare(b.created_at) : 0);
  const ids = [...new Set(all.flatMap((p) => [p.requested_by, p.decided_by]).filter((x): x is string => !!x))];
  const [{ data: people }, { data: depts }] = await Promise.all([
    ids.length ? db.from("profiles").select("id, full_name, email").in("id", ids) : Promise.resolve({ data: [] }),
    db.from("departments").select("id, name"),
  ]);
  const nm = (id: string | null) => { const p = (people ?? []).find((x) => x.id === id); return p?.full_name || p?.email || "-"; };
  const quotes = list.map((p) => p.quote_path).filter((x): x is string => !!x);
  const signed = quotes.length ? (await db.storage.from("work-files").createSignedUrls(quotes, 3600)).data ?? [] : [];
  const sum = list.reduce((a, p) => a + p.estimate, 0);
  return (
    <>
      <PageTitle title="Purchases" sub="What the team asks to buy. Approve it and Accounts buys it and records the expense; turn it down with a note." />
      <Flash ok={sp.ok} error={sp.error} />
      <nav className="mb-4 flex flex-wrap gap-2 text-sm">{TABS.map(([k, l]) => <a key={k} href={k === "requested" ? "?" : `?tab=${k}`} className={`rounded-full px-3 py-1.5 font-semibold ${k === tab ? "bg-brand text-white" : "bg-white text-navy ring-1 ring-line"}`}>{l} ({all.filter((p) => state(p) === k).length})</a>)}</nav>
      {list.length ? <>
        <p className="muted mb-3 text-sm">{list.length} request{list.length === 1 ? "" : "s"} · about {paise(sum)} in all</p>
        <div className="space-y-3">{list.map((p) => { const s = PURCHASE_STATE[purchaseState(p)], q = p.quote_path ? signed.find((x) => x.path === p.quote_path)?.signedUrl : null; return (
          <section key={p.id} id={`p-${p.id}`} className="card scroll-mt-6 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><p className="font-bold text-navy">{p.quantity} × {p.item} <span className={`pill ml-1 ${s[1]}`}>{s[0]}</span></p>
                <p className="muted">{nm(p.requested_by)}{p.department_id ? ` · ${(depts ?? []).find((d) => d.id === p.department_id)?.name ?? ""}` : ""} · asked {when(p.created_at)}{p.needed_by ? ` · needed by ${niceDay(p.needed_by)}` : ""}</p></div>
              <p className="text-lg font-bold text-navy">{paise(p.estimate)}<span className="muted block text-right text-xs font-normal">rough cost</span></p>
            </div>
            {p.details ? <p className="mt-2 whitespace-pre-line text-slate-700">{p.details}</p> : null}
            {q ? <p className="mt-1"><a className="text-brand-600 underline" href={q} target="_blank" rel="noopener noreferrer">Quote or photo</a></p> : null}
            {p.decided_by ? <p className="muted mt-1 text-xs">{p.status === "rejected" ? "Turned down" : "Approved"} by {nm(p.decided_by)}{p.decided_at ? ` · ${when(p.decided_at)}` : ""}{p.decision_note ? ` · “${p.decision_note}”` : ""}</p> : null}
            {p.status === "requested" ? p.requested_by === profile.id ? <p className="muted mt-2 text-xs">Your own request: someone else approves it.</p> : (
              <form action={decidePurchase} className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3"><input type="hidden" name="id" value={p.id} />
                <input className="input !h-9 min-w-48 flex-1" name="note" maxLength={500} placeholder="Note (needed to turn it down)" aria-label={`Note on ${p.item}`} />
                {overLimit(lim, "purchase", p.estimate, isAdmin) ? <span className="pill bg-amber-50 text-amber-800">Over {paise(lim.purchase)}: an admin approves</span> : <button className="btn !h-9" name="decision" value="approve">Approve</button>}<button className="btn-ghost !h-9" name="decision" value="reject">Turn down</button></form>) : null}
          </section>); })}</div>
      </> : <p className="muted card text-center">{tab === "requested" ? "Nothing waiting for approval." : "Nothing here."}</p>}
      <p className="muted mt-4 text-xs">Anyone on the team asks from My Work → Requests. Bought = Accounts recorded the expense; if that expense is deleted, it&apos;s back in “to buy”.</p>
    </>
  );
}
