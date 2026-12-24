import type { Metadata } from "next";
import Link from "next/link";
import { requirePlacement } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Flash, PageTitle } from "@/components/app/ui";
import { CompanyForm } from "@/app/(app)/_content/placements/Forms";

export const metadata: Metadata = { title: "Companies" };

export default async function Companies({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; q?: string }> }) {
  await requirePlacement();
  const sp = await searchParams, q = (sp.q ?? "").trim().toLowerCase();
  const sb = await createClient();
  const [{ data: companies }, { data: openings }, { data: apps }] = await Promise.all([
    sb.from("companies").select("*").order("name"),
    sb.from("openings").select("id, company_id, status"),
    sb.from("placement_applications").select("opening_id, status").eq("status", "placed"),
  ]);
  const all = (companies ?? []).filter((c) => !q || [c.name, c.industry, c.city, c.contact_name].some((x) => x?.toLowerCase().includes(q)));
  const of = (id: string) => (openings ?? []).filter((o) => o.company_id === id);
  return (
    <>
      <PageTitle title="Companies" sub="Companies that hire our students, with their HR contact and a log of every call and email." />
      <Flash ok={sp.ok} error={sp.error} />
      <details className="card mb-6" open={!companies?.length}><summary className="cursor-pointer font-bold text-navy">Add a company</summary><div className="mt-3"><CompanyForm /></div></details>
      <form className="mb-3 flex gap-2"><input className="input max-w-sm" name="q" defaultValue={sp.q} placeholder="Search name, industry, city, contact" aria-label="Search companies" /><button className="btn-ghost">Search</button></form>
      <section className="card overflow-x-auto p-0">
        <table className="table"><thead><tr><th>Company</th><th>Industry · city</th><th>HR contact</th><th>Openings</th><th>Placed</th></tr></thead>
          <tbody>{all.map((c) => { const os = of(c.id); return (
            <tr key={c.id}><td><Link className="font-semibold text-navy hover:underline" href={`/placement-cell/companies/${c.id}`}>{c.name}</Link></td>
              <td className="text-sm">{[c.industry, c.city].filter(Boolean).join(" · ") || "-"}</td>
              <td className="text-sm">{c.contact_name ?? "-"}{c.contact_phone ? <p className="muted text-xs">{c.contact_phone}</p> : null}</td>
              <td>{os.filter((o) => o.status === "open").length} open{os.length > os.filter((o) => o.status === "open").length ? <span className="muted text-xs"> · {os.length} in all</span> : null}</td>
              <td>{(apps ?? []).filter((a) => os.some((o) => o.id === a.opening_id)).length}</td></tr>); })}</tbody></table>
        {!all.length ? <p className="muted p-5">{q ? "No company matches." : "No companies yet. Add the first one above."}</p> : null}
      </section>
    </>
  );
}
