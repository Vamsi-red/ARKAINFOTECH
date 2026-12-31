import type { Metadata } from "next";
import Link from "next/link";
import { requireHr } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getContent } from "@/lib/content";
import { saveCandidate } from "@/app/actions/talent";
import { OPEN_STAGES, SOURCES, STAGE_TONE, STAGES, type Stage } from "@/lib/hr";
import { day, Flash, PageTitle, when } from "@/components/app/ui";
import Uploader from "@/components/app/Uploader";

export const metadata: Metadata = { title: "Hiring" };

// The hiring pipeline: open positions (website job postings and org chart vacancies), candidates by stage, and adding a candidate.
export default async function Hiring({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; stage?: string; q?: string }> }) {
  await requireHr();
  const sp = await searchParams;
  const sb = await createClient();
  const [{ data: all }, { data: next }, { jobs }, { data: vacancies }] = await Promise.all([
    sb.from("candidates").select("id, full_name, role, source, stage, phone, email, created_at").order("created_at", { ascending: false }).limit(1000),
    sb.from("interviews").select("candidate_id, at, round").eq("result", "pending").order("at"), // feedback due: the next one, or one still waiting for feedback
    getContent(), createAdminClient().from("vacancies").select("id, title").order("created_at"),
  ]);
  const list = all ?? [];
  const filter = sp.stage === "all" ? "all" : sp.stage === "closed" ? "closed" : sp.stage && sp.stage in STAGES ? sp.stage : "open";
  const q = (sp.q ?? "").trim().toLowerCase();
  const shown = list.filter((c) => (filter === "all" || (filter === "open" ? OPEN_STAGES.includes(c.stage as Stage) : filter === "closed" ? !OPEN_STAGES.includes(c.stage as Stage) : c.stage === filter))
    && (!q || [c.full_name, c.role, c.phone, c.email].some((v) => v?.toLowerCase().includes(q))));
  const active = (role: string) => list.filter((c) => c.role.toLowerCase() === role.toLowerCase() && OPEN_STAGES.includes(c.stage as Stage)).length;
  const roles = [...new Set([...jobs.map((j) => j.title), ...(vacancies ?? []).map((v) => v.title)])];
  const tabs: [string, string, number][] = [["open", "In progress", list.filter((c) => OPEN_STAGES.includes(c.stage as Stage)).length],
    ...OPEN_STAGES.map((s) => [s, STAGES[s], list.filter((c) => c.stage === s).length] as [string, string, number]),
    ["joined", "Joined", list.filter((c) => c.stage === "joined").length], ["closed", "Closed", list.filter((c) => !OPEN_STAGES.includes(c.stage as Stage)).length], ["all", "All", list.length]];
  return (
    <>
      <PageTitle title="Hiring" sub="Candidates for each role, from applying to joining. Schedule interviews on a candidate's page: the interviewer gets a bell and gives feedback from their My HR."><Link className="btn-ghost" href="/hr/jobs">Job postings</Link></PageTitle>
      <Flash ok={sp.ok} error={sp.error} />
      <section className="card mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold text-navy">Open positions ({roles.length})</h2><Link href="/hr/jobs" className="text-sm text-brand-600 underline">Edit job postings</Link></div>
        {roles.length ? <ul className="mt-2 flex flex-wrap gap-2 text-sm">{roles.map((r) => (
          <li key={r}><Link href={`/hr/hiring?stage=open&q=${encodeURIComponent(r)}`} className="pill bg-mist text-navy hover:bg-brand hover:text-white">{r} · {active(r)} in progress{jobs.some((j) => j.title === r) ? "" : " · org chart"}</Link></li>))}</ul>
          : <p className="muted mt-1 text-sm">No open roles. Post one under Job postings (it shows on the website&apos;s Careers page), or add a vacant position on the org chart.</p>}
      </section>

      <nav className="mb-3 flex flex-wrap gap-1" aria-label="Stages">{tabs.map(([k, l, n]) => (
        <Link key={k} href={`/hr/hiring?stage=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}`} aria-current={filter === k ? "page" : undefined}
          className={`rounded-full px-3 py-1.5 text-sm font-semibold ${filter === k ? "bg-brand text-white" : "bg-mist text-slate-600 hover:text-navy"}`}>{l} <span className="opacity-70">{n}</span></Link>))}</nav>
      <form className="mb-3 flex gap-2"><input type="hidden" name="stage" value={filter} /><input className="input !h-10 max-w-sm" name="q" defaultValue={sp.q ?? ""} placeholder="Search name, role, phone or email" aria-label="Search" /><button className="btn-ghost !h-10">Search</button></form>
      <div className="card mb-8 overflow-x-auto p-0">
        {shown.length ? <table className="table"><thead><tr><th>Candidate</th><th>Role</th><th>Stage</th><th>Interview</th><th>Source</th><th>Added</th></tr></thead>
          <tbody>{shown.map((c) => { const i = next?.find((x) => x.candidate_id === c.id); return (
            <tr key={c.id}><td><Link href={`/hr/hiring/${c.id}`} className="font-semibold text-navy hover:underline">{c.full_name}</Link><p className="muted text-xs">{c.phone || c.email}</p></td>
              <td>{c.role}</td><td><span className={`pill ${STAGE_TONE[c.stage]}`}>{STAGES[c.stage as Stage]}</span></td>
              <td className="text-sm">{i ? <>{when(i.at)}<p className="muted text-xs">{i.round}</p></> : "-"}</td><td className="text-sm">{SOURCES[c.source as keyof typeof SOURCES]}</td><td className="text-sm">{day(c.created_at)}</td></tr>); })}</tbody></table>
          : <p className="muted p-5 text-sm">No candidates here.</p>}
      </div>

      <form id="add" action={saveCandidate} className="card max-w-3xl scroll-mt-6 space-y-3">
        <h2 className="font-bold text-navy">Add a candidate</h2>
        <p className="muted text-sm">From an email or WhatsApp application, a referral, a job portal or a walk-in.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block"><span className="label">Name</span><input className="input" name="full_name" required maxLength={80} /></label>
          <label className="block"><span className="label">Applying for</span><input className="input" name="role" required maxLength={80} list="roles" placeholder="Pick or type a role" /></label>
          <label className="block"><span className="label">Phone</span><input className="input" name="phone" type="tel" maxLength={20} /></label>
          <label className="block"><span className="label">Email</span><input className="input" name="email" type="email" maxLength={120} /></label>
          <label className="block"><span className="label">Came from</span><select className="input" name="source" defaultValue="website">{Object.entries(SOURCES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <div><Uploader bucket="staff-files" folder="hiring" name="resume_path" accept="application/pdf,image/*,.doc,.docx" label="Resume (PDF, Word or photo, up to 10 MB)" /></div>
          <label className="block sm:col-span-2"><span className="label">Notes</span><textarea className="input min-h-16" name="note" maxLength={1000} placeholder="Experience, notice period, expected salary…" /></label>
        </div>
        <datalist id="roles">{roles.map((r) => <option key={r} value={r} />)}</datalist>
        <button className="btn">Add candidate</button>
      </form>
    </>
  );
}
