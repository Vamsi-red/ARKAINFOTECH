import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { findEnquiries, type EnquiryFilters } from "@/lib/enquiry-query";
import { deleteEnquiry, updateEnquiry } from "@/app/actions/admin";
import { Flash, PageTitle, Status, when } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";

export const metadata: Metadata = { title: "Enquiries" };
const STATUSES = ["new", "contacted", "interested", "enrolled", "closed"];
const followUp = (name: string, course?: string | null) =>
  `Hi ${name.split(" ")[0]}, this is Arka Infotech. Thanks for your interest${course ? ` in ${course}` : ""}! When is a good time to talk about the course, batch timings and fees?`;
const since24h = () => Date.now() - 24 * 3600e3;

export default async function Enquiries({ searchParams }: { searchParams: Promise<EnquiryFilters & { ok?: string; error?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const sb = await createClient();
  const [rows, { data: courses }] = await Promise.all([findEnquiries(sp), sb.from("courses").select("id, title").order("sort_order")]);
  const qs = new URLSearchParams(Object.entries({ q: sp.q, status: sp.status, course: sp.course, from: sp.from, to: sp.to }).filter(([, v]) => v) as [string, string][]).toString();
  const here = `/admin/enquiries${qs ? `?${qs}` : ""}`;
  const cutoff = since24h();
  return (
    <>
      <PageTitle title="Enquiries" sub={`${rows.length} shown${rows.length === 500 ? " (latest 500 — narrow the filters)" : ""}`}>
        <a className="btn-ghost" href={`/admin/enquiries/export${qs ? `?${qs}` : ""}`}>Export CSV</a>
      </PageTitle>
      <Flash ok={sp.ok} error={sp.error} />
      <form className="card mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1.4fr_1fr_1fr_auto]" method="get">
        <input className="input" name="q" defaultValue={sp.q} placeholder="Search name, phone, email, message" aria-label="Search" />
        <select className="input" name="status" defaultValue={sp.status ?? ""} aria-label="Status"><option value="">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
        <select className="input" name="course" defaultValue={sp.course ?? ""} aria-label="Course"><option value="">All courses</option>{(courses ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
        <input className="input" type="date" name="from" defaultValue={sp.from} aria-label="From date" />
        <input className="input" type="date" name="to" defaultValue={sp.to} aria-label="To date" />
        <div className="flex gap-2"><button className="btn">Filter</button>{qs ? <a className="btn-ghost" href="/admin/enquiries">Clear</a> : null}</div>
      </form>
      <div className="card overflow-x-auto p-0"><table className="table">
        <thead><tr><th>Received</th><th>Student</th><th>Course</th><th>Message</th><th>Status & notes</th></tr></thead>
        <tbody>{rows.map((e) => (
          <tr key={e.id}>
            <td className="whitespace-nowrap text-slate-500">{when(e.created_at)}</td>
            <td><p className="font-semibold">{e.name}</p>
              <p className="text-sm"><a className="underline" href={`tel:${e.phone}`}>{e.phone}</a> · <a className="text-emerald-700 underline" href={`https://wa.me/${e.phone.replace(/\D/g, "").replace(/^(\d{10})$/, "91$1")}?text=${encodeURIComponent(followUp(e.name, e.courses?.title ?? e.course_label))}`} target="_blank" rel="noopener">WhatsApp follow-up</a></p>
              <div className="mt-1 flex flex-wrap gap-1">{e.source === "syllabus" ? <span className="pill bg-violet-50 text-violet-700">Syllabus download</span> : null}
                {e.source === "offer" ? <span className="pill bg-amber-50 text-amber-800">Popup offer</span> : null}
                {e.status === "new" && Date.parse(e.created_at) < cutoff ? <span className="pill bg-red-50 text-red-700">Waiting 24h+</span> : null}</div>
              {e.email ? <a className="text-sm text-slate-500 underline" href={`mailto:${e.email}`}>{e.email}</a> : null}</td>
            <td className="text-slate-600">{e.courses?.title ?? e.course_label ?? "—"}</td>
            <td className="max-w-xs whitespace-pre-line text-slate-600">{e.message ?? "—"}</td>
            <td className="min-w-64">
              <form action={updateEnquiry} className="space-y-2">
                <input type="hidden" name="id" value={e.id} /><input type="hidden" name="back" value={here} />
                <div className="flex items-center gap-2"><Status s={e.status} />
                  <select className="input py-1.5" name="status" defaultValue={e.status} aria-label="Status">{STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
                <textarea className="input min-h-16 py-1.5" name="notes" defaultValue={e.notes ?? ""} placeholder="Notes (e.g. called, follow up Monday)" aria-label="Notes" />
                <button className="btn py-1.5">Save</button>
              </form>
              <form action={deleteEnquiry} className="mt-2"><input type="hidden" name="id" value={e.id} /><Confirm message="Delete this enquiry permanently?" className="text-xs text-red-600 underline">Delete</Confirm></form>
            </td>
          </tr>
        ))}</tbody></table>
        {!rows.length ? <p className="muted p-6 text-center">No enquiries match these filters.</p> : null}</div>
    </>
  );
}
