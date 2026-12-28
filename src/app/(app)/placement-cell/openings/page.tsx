import type { Metadata } from "next";
import Link from "next/link";
import { requirePlacement } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/enquiry-query";
import { niceDay } from "@/lib/hr";
import { OpeningForm } from "@/app/(app)/_content/placements/Forms";
import { Flash, PageTitle, Status } from "@/components/app/ui";

export const metadata: Metadata = { title: "Openings" };

export default async function Openings({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; tab?: string }> }) {
  await requirePlacement();
  const sp = await searchParams, closed = sp.tab === "closed", today = todayIST();
  const sb = await createClient();
  const [{ data: openings }, { data: companies }, { data: courses }] = await Promise.all([
    sb.from("openings").select("*, companies(name), placement_applications(status)").eq("status", closed ? "closed" : "open").order("created_at", { ascending: false }),
    sb.from("companies").select("id, name").order("name"),
    sb.from("courses").select("id, title").order("sort_order"),
  ]);
  const all = openings ?? [], course = (id: string) => courses?.find((c) => c.id === id)?.title;
  return (
    <>
      <PageTitle title="Openings" sub="Job and internship requirements from companies. Eligible students of the right courses see open ones under Career in their portal and apply; you can also shortlist students yourself." />
      <Flash ok={sp.ok} error={sp.error} />
      {companies?.length ? <details className="card mb-6"><summary className="cursor-pointer font-bold text-navy">Add an opening</summary><div className="mt-3"><OpeningForm companies={companies} courses={courses ?? []} /></div></details>
        : <p className="card mb-6 text-sm">Add the company first, under <Link className="text-brand-600 underline" href="/placement-cell/companies">Companies</Link>.</p>}
      <nav className="mb-3 flex gap-1 border-b border-line" aria-label="Openings">{[["", "Open"], ["closed", "Closed"]].map(([k, l]) => (
        <a key={k} href={`/placement-cell/openings${k ? `?tab=${k}` : ""}`} aria-current={(k === "closed") === closed ? "page" : undefined}
          className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${(k === "closed") === closed ? "border-brand text-brand-600" : "border-transparent text-slate-500 hover:text-navy"}`}>{l}</a>))}</nav>
      <section className="card overflow-x-auto p-0">
        <table className="table"><thead><tr><th>Role</th><th>Type · package</th><th>For</th><th>Apply by</th><th>Applied</th><th>Interviewing</th><th>Placed</th></tr></thead>
          <tbody>{all.map((o) => { const a = o.placement_applications, n = (s: string) => a.filter((x) => x.status === s).length; return (
            <tr key={o.id}><td><Link className="font-semibold text-navy hover:underline" href={`/placement-cell/openings/${o.id}`}>{o.title}</Link><p className="muted text-xs">{o.companies?.name} · {o.positions} position{o.positions === 1 ? "" : "s"}{o.location ? ` · ${o.location}` : ""}</p></td>
              <td className="text-sm">{o.kind}{o.package ? ` · ${o.package}` : ""}</td>
              <td className="text-xs">{o.courses.length ? o.courses.map(course).filter(Boolean).join(", ") : "Any course"}</td>
              <td className="text-sm">{o.apply_by ? <span className={o.apply_by < today ? "text-red-700" : ""}>{niceDay(o.apply_by)}</span> : "-"}</td>
              <td>{a.length}{n("applied") ? <Status s="new" label={`${n("applied")} new`} /> : null}</td><td>{n("interview")}</td><td>{n("placed")}{n("offered") ? <span className="muted text-xs"> · {n("offered")} offered</span> : null}</td></tr>); })}</tbody></table>
        {!all.length ? <p className="muted p-5">{closed ? "No closed openings." : "No open openings."}</p> : null}
      </section>
    </>
  );
}
