import type { Metadata } from "next";
import Link from "next/link";
import { requireHr } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { deleteAsset, saveAsset } from "@/app/actions/hr";
import { Flash, PageTitle, Stat } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import { ASSET_KINDS, STAFF_ROLES, niceDay } from "@/lib/hr";

export const metadata: Metadata = { title: "Assets" };
type Asset = { id: string; kind: string; name: string; serial: string | null; holder_id: string | null; issued_on: string | null; note: string | null };
type Person = { id: string; full_name: string; email: string | null };

// Every laptop, phone, SIM and ID card the company owns, and who has it. People see theirs on My HR; Exits lists what a leaver holds.
function AssetForm({ a, team, back }: { a?: Asset; team: Person[]; back: string }) {
  return (
    <form action={saveAsset} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
      {a ? <input type="hidden" name="id" value={a.id} /> : null}<input type="hidden" name="back" value={back} />
      <label className="block"><span className="label">Type</span><select className="input" name="kind" defaultValue={a?.kind ?? "laptop"}>{Object.entries(ASSET_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="block"><span className="label">Name</span><input className="input" name="name" required maxLength={120} defaultValue={a?.name} placeholder="Dell Latitude 5440" /></label>
      <label className="block"><span className="label">Serial or tag</span><input className="input" name="serial" maxLength={80} defaultValue={a?.serial ?? ""} placeholder="AK-014" /></label>
      <label className="block"><span className="label">With</span><select className="input" name="holder_id" defaultValue={a?.holder_id ?? ""}><option value="">In the office</option>{team.map((t) => <option key={t.id} value={t.id}>{t.full_name || t.email}</option>)}</select></label>
      <label className="block"><span className="label">Since</span><input className="input" type="date" name="issued_on" defaultValue={a?.issued_on ?? ""} /></label>
      <label className="block lg:col-span-5"><span className="label">Note</span><input className="input" name="note" maxLength={500} defaultValue={a?.note ?? ""} placeholder="Charger included, small dent on the lid" /></label>
      <button className="btn">{a ? "Save" : "Add"}</button>
    </form>
  );
}

export default async function Assets({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; show?: string }> }) {
  await requireHr();
  const sp = await searchParams, sb = await createClient();
  const [{ data: assets }, { data: team }] = await Promise.all([
    sb.from("assets").select("id, kind, name, serial, holder_id, issued_on, note").order("kind").order("name"),
    sb.from("profiles").select("id, full_name, email").in("role", [...STAFF_ROLES]).eq("is_demo", false).order("full_name"),
  ]);
  const all = assets ?? [], out = all.filter((a) => a.holder_id), shown = sp.show === "free" ? all.filter((a) => !a.holder_id) : sp.show === "out" ? out : all;
  const who = (id: string) => { const p = team?.find((t) => t.id === id); return p ? p.full_name || p.email : "Someone who left"; };
  const back = `/hr/assets${sp.show ? `?show=${sp.show}` : ""}`;
  return (
    <>
      <PageTitle title="Assets" sub="Laptops, phones, SIM cards and ID cards: what the company owns and who has each one. People see what they hold on My HR, and Exits lists it when they leave." />
      <Flash ok={sp.ok} error={sp.error} />
      <div className="mb-6 grid grid-cols-3 gap-3"><Stat label="Assets" value={all.length} /><Stat label="With people" value={out.length} /><Stat label="In the office" value={all.length - out.length} /></div>
      <details className="card mb-6" open={!all.length}><summary className="cursor-pointer font-bold text-navy">Add an asset</summary><div className="mt-3"><AssetForm team={team ?? []} back={back} /></div></details>
      <p className="mb-3 flex gap-3 text-sm">{[["", "All"], ["out", "With people"], ["free", "In the office"]].map(([k, l]) => <Link key={k} href={k ? `/hr/assets?show=${k}` : "/hr/assets"} className={(sp.show ?? "") === k ? "font-semibold text-navy" : "text-brand-600 underline"}>{l}</Link>)}</p>
      <ul className="space-y-3">{shown.map((a) => (
        <li key={a.id} className="card">
          <p className="mb-3 text-sm"><b className="text-navy">{a.name}</b> · {ASSET_KINDS[a.kind as keyof typeof ASSET_KINDS]}{a.serial ? ` · ${a.serial}` : ""} · {a.holder_id ? <>with <Link className="underline" href={`/hr/employees/${a.holder_id}`}>{who(a.holder_id)}</Link>{a.issued_on ? ` since ${niceDay(a.issued_on)}` : ""}</> : "in the office"}</p>
          <details><summary className="cursor-pointer text-sm text-slate-500">Edit or hand over</summary><div className="mt-3"><AssetForm a={a} team={team ?? []} back={back} /></div>
            <form action={deleteAsset} className="mt-2"><input type="hidden" name="id" value={a.id} /><input type="hidden" name="back" value={back} /><Confirm message={`Remove ${a.name} from the list (sold, lost or scrapped)? The history keeps a record.`} className="text-xs text-red-600 underline">Remove from the list</Confirm></form></details>
        </li>))}
        {!shown.length ? <li className="muted card text-center">{all.length ? "Nothing here." : "No assets yet. Add the first one above."}</li> : null}</ul>
    </>
  );
}
