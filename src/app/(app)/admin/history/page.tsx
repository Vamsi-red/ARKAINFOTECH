import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageTitle, when } from "@/components/app/ui";

export const metadata: Metadata = { title: "Change history" };
const NAMES: Record<string, string> = {
  courses: "Course", tracks: "Track", batches: "Batch", coupons: "Coupon", posts: "Blog post", trainers: "Trainer", testimonials: "Review",
  site_content: "Website content", course_resources: "Course material", payments: "Payment", enrolments: "Enrolment", profiles: "Account", enquiries: "Lead",
};
const LINK: Record<string, (id: string) => string> = {
  courses: (id) => `/admin/courses/${id}`, posts: (id) => `/admin/blog/${id}`, enquiries: (id) => `/admin/enquiries/${id}`,
  profiles: (id) => `/admin/students/${id}`, batches: (id) => `/admin/batches/${id}`, site_content: (k) => `/admin/content#${k}`,
};
const VERB = { insert: "added", update: "changed", delete: "deleted" } as const;
const PAGE = 100;

export default async function History({ searchParams }: { searchParams: Promise<{ t?: string; who?: string; before?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const sb = await createClient();
  let q = sb.from("change_log").select("*").order("id", { ascending: false }).limit(PAGE);
  if (sp.t && sp.t in NAMES) q = q.eq("table_name", sp.t);
  if (sp.who === "team") q = q.not("actor_id", "is", null);
  if (sp.who === "site") q = q.is("actor_id", null);
  if (sp.before && /^\d+$/.test(sp.before)) q = q.lt("id", Number(sp.before));
  const { data: rows } = await q;
  const keep = new URLSearchParams(Object.entries({ t: sp.t, who: sp.who }).filter(([, v]) => v) as [string, string][]);
  return (
    <>
      <PageTitle title="Change history" sub="Who added, changed or deleted what: courses, content, leads, payments and accounts." />
      <form className="card mb-6 flex flex-wrap gap-3">
        <select className="input max-w-xs" name="t" defaultValue={sp.t ?? ""} aria-label="What"><option value="">Everything</option>
          {Object.entries(NAMES).map(([k, v]) => <option key={k} value={k}>{v === "Batch" ? "Batches" : `${v}s`}</option>)}</select>
        <select className="input max-w-xs" name="who" defaultValue={sp.who ?? ""} aria-label="Who"><option value="">Anyone</option><option value="team">Arka team</option><option value="site">Website & system</option></select>
        <button className="btn">Filter</button>
      </form>
      <section className="card overflow-x-auto p-0">
        <table className="table"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Fields changed</th></tr></thead>
          <tbody>{(rows ?? []).map((r) => {
            const href = r.row_id && r.action !== "delete" ? LINK[r.table_name]?.(r.row_id) : undefined;
            const what = <>{NAMES[r.table_name] ?? r.table_name} {r.label ? <b>“{r.label}”</b> : null} {VERB[r.action as keyof typeof VERB]}</>;
            return (
              <tr key={r.id}>
                <td className="whitespace-nowrap">{when(r.at)}</td>
                <td>{r.actor_name ?? <span className="text-slate-500">{r.table_name === "enquiries" || r.table_name === "profiles" ? "Website visitor" : "System"}</span>}</td>
                <td className={r.action === "delete" ? "text-red-700" : undefined}>{href ? <a className="hover:underline" href={href}>{what}</a> : what}</td>
                <td className="text-xs text-slate-500">{r.changed.join(", ")}</td>
              </tr>);
          })}</tbody></table>
        {!rows?.length ? <p className="muted p-5">Nothing recorded yet. Changes are tracked from 12 Dec 2026.</p> : null}
      </section>
      {rows?.length === PAGE ? <p className="mt-4 text-center"><a className="btn-ghost" href={`/admin/history?${keep.toString()}${keep.size ? "&" : ""}before=${rows[rows.length - 1].id}`}>Older changes →</a></p> : null}
    </>
  );
}
