import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePlacement } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addCompanyNote, removeCompany } from "@/app/actions/placement-cell";
import { CompanyForm, OpeningForm } from "@/app/(app)/_content/placements/Forms";
import { niceDay } from "@/lib/hr";
import { lpa } from "@/lib/placements";
import { Flash, PageTitle, Status, when } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import { DocForm, DocList } from "@/app/(app)/_content/Docs";

export const metadata: Metadata = { title: "Company" };

export default async function Company({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requirePlacement();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sb = await createClient();
  const [{ data: c }, { data: openings }, { data: notes }, { data: companies }, { data: courses }, { data: docs }] = await Promise.all([
    sb.from("companies").select("*").eq("id", id).maybeSingle(),
    sb.from("openings").select("*, placement_applications(status, offer_ctc)").eq("company_id", id).order("created_at", { ascending: false }),
    sb.from("company_notes").select("*").eq("company_id", id).order("created_at", { ascending: false }).limit(100),
    sb.from("companies").select("id, name").order("name"),
    sb.from("courses").select("id, title").order("sort_order"),
    sb.from("documents").select("*").eq("company_id", id).order("created_at", { ascending: false }),
  ]);
  if (!c) notFound();
  const by = [...new Set((notes ?? []).map((n) => n.created_by).filter((x): x is string => !!x))];
  const { data: people } = by.length ? await sb.from("profiles").select("id, full_name, email").in("id", by) : { data: [] };
  const who = (pid: string | null) => { const p = people?.find((x) => x.id === pid); return p ? p.full_name || p.email : "-"; };
  const placed = (openings ?? []).flatMap((o) => o.placement_applications.filter((a) => a.status === "placed"));
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/placement-cell/companies" className="text-brand-600 underline">← Companies</Link></p>
      <PageTitle title={c.name} sub={<>{[c.industry, c.city].filter(Boolean).join(" · ")}{c.website ? <> · <a className="underline" href={c.website} target="_blank" rel="noopener noreferrer">{c.website.replace(/^https?:\/\//, "")}</a></> : null}
        {placed.length ? ` · ${placed.length} placed` : ""}{placed.some((a) => a.offer_ctc) ? `, best package ${lpa(Math.max(...placed.map((a) => a.offer_ctc ?? 0)))}` : ""}</>} />
      <Flash ok={sp.ok} error={sp.error} />

      <div className="mb-6 grid gap-4 lg:grid-cols-[1fr_22rem]">
        <section className="card">
          <h2 className="font-bold text-navy">Openings</h2>
          {openings?.length ? <ul className="mt-2 divide-y divide-line text-sm">{openings.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><Link className="font-semibold text-navy hover:underline" href={`/placement-cell/openings/${o.id}`}>{o.title}</Link> <span className="text-slate-500">· {o.kind}{o.package ? ` · ${o.package}` : ""}{o.apply_by ? ` · apply by ${niceDay(o.apply_by)}` : ""}</span></span>
              <span className="flex items-center gap-2 text-xs">{o.placement_applications.length} applied · {o.placement_applications.filter((a) => a.status === "placed").length} placed <Status s={o.status === "open" ? "active" : "closed"} label={o.status} /></span></li>))}</ul>
            : <p className="muted mt-1 text-sm">No openings yet.</p>}
          <details className="mt-3 border-t border-line pt-3"><summary className="cursor-pointer text-sm font-semibold text-brand-600">Add an opening</summary>
            <div className="mt-3"><OpeningForm companies={companies ?? []} courses={courses ?? []} company={c.id} back={`/placement-cell/companies/${c.id}`} /></div></details>
        </section>
        <section className="card text-sm">
          <h2 className="font-bold text-navy">HR contact</h2>
          {c.contact_name || c.contact_email || c.contact_phone ? <div className="mt-2 space-y-1">
            <p><b>{c.contact_name ?? "-"}</b>{c.contact_role ? <span className="text-slate-500"> · {c.contact_role}</span> : null}</p>
            {c.contact_phone ? <p><a className="text-brand-600 underline" href={`tel:${c.contact_phone}`}>{c.contact_phone}</a></p> : null}
            {c.contact_email ? <p><a className="text-brand-600 underline" href={`mailto:${c.contact_email}`}>{c.contact_email}</a></p> : null}
          </div> : <p className="muted mt-1">Not added yet.</p>}
          {c.notes ? <p className="mt-3 whitespace-pre-line text-slate-600">{c.notes}</p> : null}
        </section>
      </div>

      <section id="log" className="card mb-6 scroll-mt-6">
        <h2 className="font-bold text-navy">Contact log</h2>
        <form action={addCompanyNote} className="mt-2 flex flex-wrap items-end gap-2">
          <input type="hidden" name="company_id" value={c.id} />
          <label className="block min-w-64 flex-1"><span className="label">What happened</span><input className="input" name="note" required maxLength={1000} placeholder="e.g. Called Priya: they'll send 2 DevOps openings next week" /></label>
          <button className="btn">Add</button>
        </form>
        {notes?.length ? <ul className="mt-3 divide-y divide-line text-sm">{notes.map((n) => <li key={n.id} className="py-2"><p className="whitespace-pre-line">{n.note}</p><p className="muted text-xs">{who(n.created_by)} · {when(n.created_at)}</p></li>)}</ul>
          : <p className="muted mt-2 text-sm">Nothing logged yet: calls, emails, visits and what was agreed.</p>}
      </section>

      <section id="documents" className="card mb-6 scroll-mt-6"><h2 className="font-bold text-navy">Documents</h2>
        <p className="muted text-sm">MoU, job descriptions, brochures, offer templates: private to the Placements team.</p>
        <div className="mt-1"><DocList docs={docs ?? []} canEdit back={`/placement-cell/companies/${c.id}`} empty="None yet." /></div>
        <details className="mt-2"><summary className="cursor-pointer text-sm font-semibold text-brand-600">Add a document</summary><DocForm back={`/placement-cell/companies/${c.id}`} companyId={c.id} /></details>
      </section>

      <details className="card mb-6"><summary className="cursor-pointer font-bold text-navy">Change the details</summary><div className="mt-3"><CompanyForm c={c} /></div>
        <form action={removeCompany} className="mt-3 border-t border-line pt-3"><input type="hidden" name="id" value={c.id} /><Confirm message={`Remove ${c.name}?`} className="text-xs text-red-600 underline">Remove this company</Confirm></form></details>
    </>
  );
}
