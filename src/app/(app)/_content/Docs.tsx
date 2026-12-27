import { createAdminClient } from "@/lib/supabase/admin";
import { ackDocument, deleteDocument, saveDocument } from "@/app/actions/operations";
import { getSession } from "@/lib/auth";
import { STAFF_ROLES } from "@/lib/hr";
import { day } from "@/components/app/ui";
import { DOC_CATEGORY, type DocCategory } from "@/lib/ops";
import { fileLabel } from "@/lib/work";
import Uploader from "@/components/app/Uploader";
import Confirm from "@/components/app/Confirm";
import type { Tables } from "@/lib/database.types";

type Doc = Tables<"documents">;
const ACCEPT = "image/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.zip";

// Documents the caller already found the viewer may see, with short signed links to open them.
export async function DocList({ docs, canEdit, back, depts = [], empty }: { docs: Doc[]; canEdit: boolean; back: string; depts?: { id: string; name: string }[]; empty: string }) {
  if (!docs.length) return <p className="muted text-sm">{empty}</p>;
  const signed = (await createAdminClient().storage.from("work-files").createSignedUrls(docs.map((d) => d.path), 3600)).data ?? [];
  const url = (p: string) => signed.find((s) => s.path === p)?.signedUrl ?? undefined;
  // documents people must confirm they've read: the viewer's own "I've read it", and for editors who hasn't yet
  const askIds = docs.filter((d) => d.needs_ack).map((d) => d.id), db = createAdminClient();
  const [{ user }, { data: acks }, { data: team }] = await Promise.all([
    getSession(),
    askIds.length ? db.from("document_acks").select("document_id, user_id, acked_at").in("document_id", askIds) : Promise.resolve({ data: [] }),
    askIds.length && canEdit ? db.from("profiles").select("id, full_name, email, department_id").in("role", [...STAFF_ROLES]).eq("is_demo", false).order("full_name") : Promise.resolve({ data: [] }),
  ]);
  return (
    <ul className="divide-y divide-line">{docs.map((d) => {
      const mine = d.needs_ack ? (acks ?? []).find((a) => a.document_id === d.id && a.user_id === user?.id) : undefined;
      const owed = d.needs_ack ? (team ?? []).filter((t) => (!d.department_id || t.department_id === d.department_id) && !(acks ?? []).some((a) => a.document_id === d.id && a.user_id === t.id)) : [];
      const due = d.needs_ack ? (team ?? []).filter((t) => !d.department_id || t.department_id === d.department_id).length : 0;
      return (
      <li key={d.id} id={`doc-${d.id}`} className="flex scroll-mt-6 flex-wrap items-start justify-between gap-2 py-3">
        <div className="min-w-0">
          {url(d.path) ? <a className="font-semibold text-navy underline" href={url(d.path)} target="_blank" rel="noopener noreferrer">{d.title}</a> : <b className="text-navy">{d.title}</b>}
          <span className="muted text-xs"> · {DOC_CATEGORY[d.category as DocCategory] ?? d.category}{d.company_id ? "" : ` · ${depts.find((x) => x.id === d.department_id)?.name ?? "Whole team"}`} · {fileLabel(d.path)} · {day(d.created_at)}</span>
          {d.description ? <p className="text-sm text-slate-600">{d.description}</p> : null}
          {d.needs_ack ? <div className="mt-1 flex flex-wrap items-center gap-3 text-sm">
            {mine ? <span className="text-emerald-700">✓ You confirmed you&apos;ve read it ({day(mine.acked_at)})</span>
              : <form action={ackDocument}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={back} /><button className="btn !py-1">I&apos;ve read it</button></form>}
            {canEdit ? <details className="text-slate-600"><summary className="cursor-pointer">Confirmed by {due - owed.length} of {due}</summary>
              {owed.length ? <p className="mt-1 text-xs">Not yet: {owed.map((t) => t.full_name || t.email).join(", ")}</p> : <p className="mt-1 text-xs">Everyone has.</p>}</details> : null}
          </div> : null}
        </div>
        {canEdit ? <form action={deleteDocument}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={back} />
          <Confirm message={`Remove “${d.title}” for everyone?`} className="text-xs text-red-600 underline">Remove</Confirm></form> : null}
      </li>); })}</ul>
  );
}

// Add a document: for the whole team or a department, or (with companyId) for one company.
export function DocForm({ back, depts = [], dept, companyId, deptOnly }: { back: string; depts?: { id: string; name: string }[]; dept?: string; companyId?: string; deptOnly?: boolean }) {
  const id = crypto.randomUUID();
  return (
    <form action={saveDocument} className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={back} />
      {companyId ? <input type="hidden" name="company_id" value={companyId} /> : null}
      <label className="block"><span className="label">Title</span><input className="input" name="title" required maxLength={160} placeholder={companyId ? "e.g. MoU 2027, Job description" : "e.g. Leave policy 2027"} /></label>
      {companyId ? null : <>
        <label className="block"><span className="label">Kind</span><select className="input" name="category" defaultValue="policy">{Object.entries(DOC_CATEGORY).filter(([k]) => k !== "company").map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        {deptOnly ? <input type="hidden" name="department_id" value={dept} /> : <label className="block"><span className="label">Who sees it</span><select className="input" name="department_id" defaultValue={dept ?? ""}><option value="">Everyone on the team</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name} only</option>)}</select></label>}
      </>}
      <label className="block"><span className="label">Note (optional)</span><input className="input" name="description" maxLength={500} placeholder="What it's for, which version" /></label>
      {companyId ? null : <label className="flex items-center gap-2 sm:pt-6"><input type="checkbox" name="needs_ack" /> Everyone it&apos;s for must confirm they&apos;ve read it</label>}
      <div className="sm:col-span-2"><Uploader bucket="work-files" folder={`docs/${id}`} name="path" accept={ACCEPT} label="File (up to 20 MB)" /></div>
      <div><button className="btn">Add document</button></div>
    </form>
  );
}
