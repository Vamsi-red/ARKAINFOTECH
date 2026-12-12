import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addManager, removeManager } from "@/app/actions/admin";
import { Flash, PageTitle, Status, day } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";

export const metadata: Metadata = { title: "Team" };

export default async function Team({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const sb = await createClient();
  const { data: staff } = await sb.from("profiles").select("id, full_name, email, role, created_at").in("role", ["admin", "manager"]).order("role").order("created_at");
  return (
    <>
      <PageTitle title="Team" sub="Admins see everything. Content managers work in /manager: courses, blog, trainers, testimonials and website text. They can't see enquiries, students, payments or coupons." />
      <Flash ok={sp.ok} error={sp.error} />
      <form action={addManager} className="card mb-6 flex flex-wrap items-end gap-3">
        <label className="block min-w-64 flex-1"><span className="label">Add a content manager (email they registered with)</span><input className="input" name="email" type="email" required placeholder="name@example.com" /></label>
        <button className="btn">Make manager</button>
        <p className="muted w-full">They need an account first: send them <b>/register</b>, then add their email here.</p>
      </form>
      <div className="card overflow-x-auto p-0"><table className="table">
        <thead><tr><th>Name</th><th>Role</th><th>Since</th><th></th></tr></thead>
        <tbody>{(staff ?? []).map((s) => (
          <tr key={s.id}><td><p className="font-semibold">{s.full_name || "-"}</p><p className="muted">{s.email}</p></td>
            <td><Status s={s.role === "admin" ? "active" : "interested"} label={s.role} /></td><td>{day(s.created_at)}</td>
            <td>{s.role === "manager" ? <form action={removeManager}><input type="hidden" name="id" value={s.id} /><Confirm message={`Remove ${s.email} as manager? They become a normal student account.`} className="text-sm text-red-600 underline">Remove</Confirm></form> : null}</td></tr>
        ))}</tbody></table></div>
    </>
  );
}
