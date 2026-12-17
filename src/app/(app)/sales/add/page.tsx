import type { Metadata } from "next";
import { requireLeads } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { quickAdd } from "@/app/actions/sales";
import { SOURCES } from "@/lib/sales-team";
import { Flash, PageTitle } from "@/components/app/ui";

export const metadata: Metadata = { title: "Add lead" };

export default async function AddLead({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireLeads("/sales");
  const sp = await searchParams;
  const { data: courses } = await (await createClient()).from("courses").select("id, title").eq("published", true).order("sort_order");
  return (
    <>
      <PageTitle title="Add a lead" sub="Walk-ins, phone calls, college visits and referrals. It's assigned to you. If the phone number is already a lead, we tell you whose it is." />
      <Flash ok={sp.ok} error={sp.error} />
      <form action={quickAdd} className="card grid max-w-3xl gap-4 sm:grid-cols-2">
        <label className="block"><span className="label">Name *</span><input className="input" name="name" required maxLength={120} autoFocus /></label>
        <label className="block"><span className="label">Phone / WhatsApp *</span><input className="input" name="phone" type="tel" required maxLength={20} placeholder="e.g. 98765 43210" /></label>
        <label className="block"><span className="label">Email</span><input className="input" name="email" type="email" maxLength={200} /></label>
        <label className="block"><span className="label">Where did they come from? *</span><select className="input" name="source" required defaultValue="walk_in">{Object.entries(SOURCES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label className="block"><span className="label">Course</span><select className="input" name="course_id" defaultValue=""><option value="">Not decided</option>{(courses ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
        <label className="block"><span className="label">College</span><input className="input" name="college" maxLength={160} placeholder="e.g. JNTU Hyderabad" /></label>
        <label className="block sm:col-span-2"><span className="label">Note</span><textarea className="input min-h-20" name="note" maxLength={2000} placeholder="What they're looking for, best time to call, who referred them…" /></label>
        <div className="sm:col-span-2"><button className="btn">Add lead</button></div>
      </form>
    </>
  );
}
