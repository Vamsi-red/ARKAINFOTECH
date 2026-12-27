import { createClient } from "@/lib/supabase/server";
import { workFor } from "@/lib/work";
import { ASSET_KINDS, niceDay } from "@/lib/hr";

// On My HR: policies waiting for "I've read it", and the company assets HR has noted are with you.
export default async function MyThings({ id, role, dept }: { id: string; role: string; dept: string | null }) {
  const sb = await createClient();
  const [{ data: asks }, { data: acked }, { data: held }] = await Promise.all([
    sb.from("documents").select("id, title").eq("needs_ack", true).is("company_id", null).or(dept ? `department_id.is.null,department_id.eq.${dept}` : "department_id.is.null").order("created_at"),
    sb.from("document_acks").select("document_id").eq("user_id", id),
    sb.from("assets").select("id, kind, name, serial, issued_on").eq("holder_id", id).order("issued_on"),
  ]);
  const owed = (asks ?? []).filter((d) => !(acked ?? []).some((a) => a.document_id === d.id));
  if (!owed.length && !held?.length) return null;
  return (
    <div className="mb-6 grid gap-4 lg:grid-cols-2">
      {owed.length ? <section className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200"><p className="font-semibold">Please read and confirm ({owed.length})</p>
        <ul className="mt-1 space-y-0.5">{owed.map((d) => <li key={d.id}><a className="underline" href={`${workFor(role)}?tab=documents#doc-${d.id}`}>{d.title}</a></li>)}</ul></section> : null}
      {held?.length ? <section id="assets" className="card scroll-mt-6 text-sm"><p className="font-semibold text-navy">Company assets with you</p>
        <ul className="mt-1 space-y-0.5">{held.map((a) => <li key={a.id}>{a.name} · {ASSET_KINDS[a.kind as keyof typeof ASSET_KINDS]}{a.serial ? ` · ${a.serial}` : ""}{a.issued_on ? <span className="text-slate-500"> · since {niceDay(a.issued_on)}</span> : null}</li>)}</ul>
        <p className="muted mt-1 text-xs">Something wrong here? Tell HR under Requests.</p></section> : null}
    </div>
  );
}
