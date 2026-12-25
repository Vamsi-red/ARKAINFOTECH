import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageTitle, when } from "@/components/app/ui";
import { VIEW_KINDS, type ViewKind } from "@/lib/sensitive-core";

export const metadata: Metadata = { title: "Who opened salaries and IDs" };

const PAGE = 200;
const UUID = /^[0-9a-f-]{36}$/;

// Admins: each time someone opened another person's salary, payslip, payroll month, documents or a vendor's bank details.
export default async function Opened({ searchParams }: { searchParams: Promise<{ who?: string; before?: string }> }) {
  await requireAdmin();
  const sp = await searchParams, db = createAdminClient(); // admins only, checked above
  const person = sp.who && UUID.test(sp.who) ? sp.who : null;
  let q = db.from("sensitive_views").select("*").order("id", { ascending: false }).limit(PAGE);
  if (person) q = q.or(`viewer_id.eq.${person},subject_id.eq.${person}`);
  if (sp.before && /^\d+$/.test(sp.before)) q = q.lt("id", Number(sp.before));
  const { data: rows } = await q;
  const ids = [...new Set((rows ?? []).flatMap((r) => [r.viewer_id, r.subject_id]).filter((x): x is string => !!x))];
  const { data: people } = ids.length ? await db.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  const name = (id: string | null) => { const p = people?.find((x) => x.id === id); return p ? p.full_name || p.email : "-"; };
  const who = person ? name(person) : null;
  return (
    <>
      <p className="mb-2 text-sm"><a href="/admin/history" className="text-brand-600 underline">← Change history</a></p>
      <PageTitle title={who ? `Who opened: ${who}` : "Who opened salaries and IDs"}
        sub={who ? "What they opened of other people's, and who opened theirs." : "Each time someone opened another person's salary, payslip, payroll month or documents, or a vendor's bank details. People opening their own aren't listed."} />
      <section className="card overflow-x-auto p-0">
        {rows?.length ? <table className="table"><thead><tr><th>When</th><th>Who opened it</th><th>What</th><th>Whose</th></tr></thead><tbody>
          {rows.map((r) => <tr key={r.id}><td className="whitespace-nowrap text-sm">{when(r.at)}</td>
            <td>{r.viewer_id ? <a className="hover:underline" href={`/admin/history/opened?who=${r.viewer_id}`}>{name(r.viewer_id)}</a> : "-"}</td>
            <td>{VIEW_KINDS[r.kind as ViewKind] ?? r.kind}{r.ref ? <span className="text-slate-500"> · {r.ref}</span> : null}</td>
            <td>{r.subject_id ? <a className="hover:underline" href={`/admin/history/opened?who=${r.subject_id}`}>{name(r.subject_id)}</a> : r.kind === "vendor_bank" ? "Vendor" : "Everyone on that payroll"}</td></tr>)}
        </tbody></table> : <p className="muted p-5">Nothing opened{who ? " by or about them" : ""} yet.</p>}
      </section>
      {rows?.length === PAGE ? <p className="mt-4 text-center"><a className="btn-ghost" href={`/admin/history/opened?${person ? `who=${person}&` : ""}before=${rows[rows.length - 1].id}`}>Older</a></p> : null}
    </>
  );
}
