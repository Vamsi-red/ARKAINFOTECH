import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { STAFF_ROLES } from "@/lib/hr";
import { PageTitle } from "@/components/app/ui";
import { ActivityTable, NAMES, PLURAL, UUID } from "@/app/(app)/_content/Activity";

export const metadata: Metadata = { title: "Change history" };

const PAGE = 100;

export default async function History({ searchParams }: { searchParams: Promise<{ t?: string; who?: string; before?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const sb = await createClient();
  const person = sp.who && UUID.test(sp.who) ? sp.who : null;
  let q = sb.from("change_log").select("*").order("id", { ascending: false }).limit(PAGE);
  if (sp.t && sp.t in NAMES) q = q.eq("table_name", sp.t);
  if (sp.who === "team") q = q.not("actor_id", "is", null);
  if (sp.who === "site") q = q.is("actor_id", null);
  if (person) q = q.or(`actor_id.eq.${person},and(table_name.eq.profiles,row_id.eq.${person})`); // what they did, and changes to their account
  if (sp.before && /^\d+$/.test(sp.before)) q = q.lt("id", Number(sp.before));
  const [{ data: rows }, { data: staff }] = await Promise.all([q, sb.from("profiles").select("id, full_name, email").in("role", [...STAFF_ROLES]).order("full_name")]);

  const who = person ? staff?.find((p) => p.id === person) : null;
  const keep = new URLSearchParams(Object.entries({ t: sp.t, who: sp.who }).filter(([, v]) => v) as [string, string][]);
  return (
    <>
      <PageTitle title={who ? `Activity: ${who.full_name || who.email}` : "Change history"} sub={who ? "Everything they added, changed or deleted, and changes to their account." : "Who added, changed or deleted what, with old and new values."} />
      <form className="card mb-6 flex flex-wrap gap-3">
        <select className="input max-w-xs" name="t" defaultValue={sp.t ?? ""} aria-label="What"><option value="">Everything</option>
          {Object.entries(NAMES).map(([k, v]) => <option key={k} value={k}>{PLURAL[v] ?? `${v}s`}</option>)}</select>
        <select className="input max-w-xs" name="who" defaultValue={sp.who ?? ""} aria-label="Who"><option value="">Anyone</option><option value="team">Arka team</option><option value="site">Website & system</option>
          <optgroup label="Person">{(staff ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</optgroup></select>
        <button className="btn">Filter</button>
        <a className="self-center text-sm text-brand-600 underline sm:ml-auto" href={`/admin/history/opened${person ? `?who=${person}` : ""}`}>Who opened salaries and IDs</a>
      </form>
      <section className="card overflow-x-auto p-0">
        <ActivityTable rows={rows ?? []} links empty={`Nothing recorded${who ? " for this person" : ""} yet. Changes are tracked from 12 Dec 2026; old and new values from 24 Dec 2026.`} />
      </section>
      {rows?.length === PAGE ? <p className="mt-4 text-center"><a className="btn-ghost" href={`/admin/history?${keep.toString()}${keep.size ? "&" : ""}before=${rows[rows.length - 1].id}`}>Older changes →</a></p> : null}
    </>
  );
}
