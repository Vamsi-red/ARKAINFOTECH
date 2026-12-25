import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { saveAccess } from "@/app/actions/admin";
import { EXTRA_ROLES, isExtraRole } from "@/lib/roles";
import { Flash } from "@/components/app/ui";
import Employee from "@/app/(app)/_content/hr/Employee";

export const metadata: Metadata = { title: "Employee" };
const MAIN: Record<string, string> = { counsellor: "Sales: their own leads (and their team's, if they lead one), collections and incentives" };

export default async function AdminEmployee({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; s?: string }> }) {
  await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { data: p } = /^[0-9a-f-]{36}$/.test(id) ? await (await createClient()).from("profiles").select("role, extra_roles").eq("id", id).maybeSingle() : { data: null };
  const main = p && isExtraRole(p.role) ? `${EXTRA_ROLES[p.role].name}: ${EXTRA_ROLES[p.role].can}` : p ? MAIN[p.role] : null;
  return (
    <>
      <Employee id={id} sp={sp} base="/admin/team" isAdmin />
      {p && p.role !== "admin" && p.role !== "student" ? (
        <section id="access" className="card mt-6 max-w-3xl scroll-mt-6">
          <h2 className="font-bold text-navy">Access</h2>
          {sp.s === "access" ? <Flash ok={sp.ok} error={sp.error} /> : null}
          <p className="muted mt-1 text-sm">Main role, where they land and keep their My Work and My HR: <b className="text-navy">{main}</b>. Tick any other areas they also run; they switch between them from the menu.</p>
          <form action={saveAccess} className="mt-3">
            <input type="hidden" name="id" value={id} />
            <div className="divide-y divide-line">{Object.entries(EXTRA_ROLES).filter(([r]) => r !== p.role).map(([r, x]) => (
              <label key={r} className="flex items-start gap-3 py-2.5"><input type="checkbox" name="extra" value={r} defaultChecked={p.extra_roles.includes(r)} className="mt-1" />
                <span><b className="text-navy">{x.name}</b><span className="muted block text-xs">{x.can}</span></span></label>))}</div>
            <button className="btn mt-3">Save access</button>
          </form>
          <p className="muted mt-3 text-xs">Sales and admin are main roles only (change the main role from Team). What each team can approve on its own is in Rules → Approval limits; department heads are set in Org settings.</p>
        </section>
      ) : null}
    </>
  );
}
