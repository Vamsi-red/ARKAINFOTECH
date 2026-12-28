import type { Metadata } from "next";
import { myTree, requireLeads, type LeadsBase } from "@/lib/auth";
import { lostLabel } from "@/lib/lost";
import { createClient } from "@/lib/supabase/server";
import { findEnquiries, todayIST, type EnquiryFilters } from "@/lib/enquiry-query";
import { Flash, PageTitle, Status, when, Downloads } from "@/components/app/ui";
import LeadBoard, { type BoardLead } from "./LeadBoard";
import BulkBar from "./BulkBar";
import { bulkLeads } from "@/app/actions/leads";
import { SCORE_TONE, SOURCES, leadScore, sweepStaleLeads } from "@/lib/sales-team";
import { after } from "next/server";
import { leadNo, STAGES, stageLabel } from "@/lib/stages";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Leads" };
const CHANNELS = ["direct", "google", "instagram", "facebook", "whatsapp", "linkedin", "youtube", "referral", "referral-code", "email"];
const msAgo = (ms: number) => Date.now() - ms;
const initials = (n?: string | null) => (n ?? "").split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
const age = (d: string) => { const m = Math.floor((Date.now() - Date.parse(d)) / 6e4), h = Math.floor(m / 60); return m < 2 ? "just now" : m < 60 ? `${m}m ago` : h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`; };

const SOURCE_LABEL: Record<string, string> = { syllabus: "Brochure download", offer: "Popup offer", checkout: "Opened checkout", import: "Imported", waitlist: "Waitlist", register: "Enrol form", ...SOURCES };
type SP = Omit<EnquiryFilters, "ids"> & { ok?: string; error?: string; view?: string };

export default async function Leads({ searchParams, base }: { searchParams: Promise<SP>; base: LeadsBase }) {
  const { profile, isAdmin } = await requireLeads(base);
  const sp = await searchParams;
  after(() => sweepStaleLeads());
  const board = sp.view !== "list";
  const sb = await createClient();
  const [rows, { data: courses }] = await Promise.all([
    findEnquiries({ ...sp, ids: undefined, status: board ? undefined : sp.status }, board ? 300 : 500, profile.id),
    sb.from("courses").select("id, title").order("sort_order"),
  ]);
  const [{ data: admins }, { data: templates }] = await Promise.all([
    (isAdmin ? sb.from("profiles").select("id, full_name, email").in("role", ["admin", "manager", "counsellor"]) : sb.from("profiles").select("id, full_name, email").in("id", (await myTree(false)) ?? [])).order("full_name"), // salespeople: their own tree
    sb.from("message_templates").select("id, name").order("sort_order"),
  ]);
  const today = todayIST(), dayAgo = msAgo(864e5);
  const overdue = (e: (typeof rows)[number]) =>
    !["enrolled", "closed"].includes(e.status) && ((!!e.next_follow_up && e.next_follow_up <= today) || (e.status === "new" && !e.next_follow_up && Date.parse(e.created_at) < dayAgo));
  const filters = Object.entries({ q: sp.q, status: sp.status, priority: sp.priority, course: sp.course, from: sp.from, to: sp.to, owner: sp.owner, due: sp.due, channel: sp.channel, source: sp.source }).filter(([, v]) => v) as [string, string][];
  const qs = new URLSearchParams(filters).toString();
  const link = (view: string) => `${base}/enquiries?${new URLSearchParams([...filters, ["view", view]]).toString()}`;
  const due = rows.filter(overdue).length;
  const cards: BoardLead[] = rows.map((e) => ({
    id: e.id, name: e.name, phone: e.phone, course: e.courses?.title ?? e.course_label, status: e.status,
    owner: e.owner ? initials(e.owner.full_name || e.owner.email) : null, follow: e.next_follow_up, overdue: overdue(e), channel: e.channel, age: age(e.created_at),
    hot: e.hot, lost: lostLabel(e.lost_reason, e.notes), score: leadScore(e).label, high: e.priority === "high",
  }));
  return (
    <>
      <PageTitle title="Leads" sub={<>{rows.length} lead{rows.length === 1 ? "" : "s"}{due ? <> · <a className="font-semibold text-red-600 underline" href={`${base}/enquiries?${new URLSearchParams([...filters.filter(([k]) => k !== "due"), ["due", "1"], ["view", board ? "board" : "list"]])}`}>{due} need follow-up now</a></> : null}</>}>
        <div className="flex rounded-lg bg-white p-1 ring-1 ring-line">
          <a className={`rounded-md px-3 py-1.5 text-sm font-semibold ${board ? "bg-brand text-white" : "text-slate-600"}`} href={link("board")}>Board</a>
          <a className={`rounded-md px-3 py-1.5 text-sm font-semibold ${!board ? "bg-brand text-white" : "text-slate-600"}`} href={link("list")}>List</a>
        </div>
        {isAdmin ? <><a className="btn-ghost" href="/admin/enquiries/import">Import CSV</a><Downloads href={`/admin/enquiries/export${qs ? `?${qs}` : ""}`} label="Export CSV" /></> : null}
      </PageTitle>
      <Flash ok={sp.ok} error={sp.error} />
      <form className="card mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" method="get">
        <input type="hidden" name="view" value={board ? "board" : "list"} />
        <input className="input" name="q" defaultValue={sp.q} placeholder="Search name, phone, email, college, L-number" aria-label="Search" />
        <select className="input" name="owner" defaultValue={sp.owner ?? ""} aria-label="Owner"><option value="">Any owner</option><option value="me">My leads</option><option value="none">Unassigned</option></select>
        <select className="input" name="channel" defaultValue={sp.channel ?? ""} aria-label="Source"><option value="">Any source</option>{CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}</select>
        <select className="input" name="source" defaultValue={sp.source ?? ""} aria-label="Form"><option value="">Any form</option><option value="website">Enquiry form</option><option value="syllabus">Brochure download</option><option value="offer">Popup offer</option><option value="checkout">Opened checkout</option><option value="import">Imported</option><option value="waitlist">Waitlist</option><option value="register">Enrol form</option>{Object.entries(SOURCES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        {board ? <select className="input" name="due" defaultValue={sp.due ?? ""} aria-label="Follow-up"><option value="">All leads</option><option value="1">Follow-up due</option><option value="none">No follow-up date</option></select>
          : <select className="input" name="status" defaultValue={sp.status ?? ""} aria-label="Status"><option value="">All stages</option>{STAGES.map((s) => <option key={s} value={s}>{stageLabel(s)}</option>)}</select>}
        <select className="input" name="priority" defaultValue={sp.priority ?? ""} aria-label="Priority"><option value="">Any priority</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select>
        <select className="input" name="course" defaultValue={sp.course ?? ""} aria-label="Course"><option value="">All courses</option>{(courses ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
        <div className="flex gap-2"><button className="btn">Filter</button>{qs ? <a className="btn-ghost" href={link(board ? "board" : "list")}>Clear</a> : null}</div>
      </form>

      {board ? (<>
        <BulkBar formId="bulk" isAdmin={isAdmin} admins={(admins ?? []).map((a) => ({ id: a.id, name: a.full_name || a.email || "Admin" }))} templates={templates ?? []} />
        <form id="bulk" action={bulkLeads}><input type="hidden" name="back" value={`${base}/enquiries${qs ? `?${qs}` : ""}`} /></form>
        <LeadBoard leads={cards} base={base} />
      </>) : (<>
        <BulkBar formId="bulk" isAdmin={isAdmin} admins={(admins ?? []).map((a) => ({ id: a.id, name: a.full_name || a.email || "Admin" }))} templates={templates ?? []} />
        <form id="bulk" action={bulkLeads}><input type="hidden" name="back" value={`${base}/enquiries?view=list${qs ? `&${qs}` : ""}`} />
        <div className="card overflow-x-auto p-0 pb-16"><table className="table">
          <thead><tr><th className="w-8"><span className="sr-only">Select</span></th><th>Received</th><th>Lead</th><th>Course</th><th>Source</th><th>Stage</th><th>Owner</th><th>Follow-up</th></tr></thead>
          <tbody>{rows.map((e) => (
            <tr key={e.id}>
              <td><input type="checkbox" name="ids" value={e.id} aria-label={`Select ${e.name}`} className="h-4 w-4" /></td>
              <td className="whitespace-nowrap text-slate-500">{when(e.created_at)}</td>
              <td><a className="font-semibold text-navy hover:underline" href={`${base}/enquiries/${e.id}`}>{e.name}</a>{e.priority === "high" && !["enrolled", "closed"].includes(e.status) ? <span className="pill ml-2 bg-red-50 text-xs text-red-700">High</span> : null}{e.hot && !["enrolled", "closed"].includes(e.status) ? <span className="pill ml-2 bg-orange-50 text-xs text-orange-700">Hot</span> : !["enrolled", "closed"].includes(e.status) ? <span className={`pill ml-2 text-xs ${SCORE_TONE[leadScore(e).label]}`}>{leadScore(e).label}</span> : null}<p className="text-sm text-slate-500">{e.phone}{e.college ? ` · ${e.college}` : ""}</p></td>
              <td className="text-slate-600">{e.courses?.title ?? e.course_label ?? "-"}</td>
              <td>{e.channel ? <span className="pill bg-mist text-slate-600">{e.channel}</span> : "-"}{e.source !== "website" ? <p className="mt-1 text-xs text-slate-500">{SOURCE_LABEL[e.source] ?? e.source}</p> : null}</td>
              <td><Status s={e.status} label={stageLabel(e.status, e.owner_id)} /><p className="text-xs text-slate-400">{leadNo(e.lead_no)}</p>{e.status === "closed" && e.lost_reason ? <p className="mt-1 text-xs text-slate-500">{lostLabel(e.lost_reason, e.notes)}</p> : null}</td>
              <td>{e.owner?.full_name || e.owner?.email || <span className="text-slate-400">-</span>}</td>
              <td className={overdue(e) ? "font-semibold text-red-600" : ""}>{e.next_follow_up ? dayLabel(e.next_follow_up) : (overdue(e) ? "Waiting 24h+" : "-")}</td>
            </tr>
          ))}</tbody></table>
          {!rows.length ? <p className="muted p-6 text-center">No leads match these filters.</p> : null}</div>
        </form></>
      )}
    </>
  );
}
