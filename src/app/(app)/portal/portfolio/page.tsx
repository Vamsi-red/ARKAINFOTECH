import type { Metadata } from "next";
import Uploader from "@/components/app/Uploader";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { portfolioExtras } from "@/lib/portfolio";
import { siteUrl } from "@/lib/email";
import { savePortfolio } from "@/app/actions/portfolio";
import { Flash, PageTitle } from "@/components/app/ui";

export const metadata: Metadata = { title: "Portfolio builder" };
const slugOf = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);

export default async function PortfolioBuilder({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { profile } = await requireStudent("/portal/portfolio");
  const sp = await searchParams;
  const [{ data: p }, extras] = await Promise.all([(await createClient()).from("portfolios").select("*").eq("student_id", profile.id).maybeSingle(), portfolioExtras(profile.id)]);
  const projects = Array.isArray(p?.projects) ? (p.projects as { title?: string; url?: string; about?: string; image?: string }[]) : [];
  const url = p ? `${siteUrl()}/portfolio/${p.slug}` : null;
  return (
    <>
      <PageTitle title="Portfolio builder" sub="One page to share with recruiters: who you are, your skills, projects and Arka certificates." >
        {p?.is_public ? <a className="btn-ghost" href={`/portfolio/${p.slug}`} target="_blank" rel="noopener">View my portfolio</a> : null}
      </PageTitle>
      <Flash ok={sp.ok} error={sp.error} />
      {url ? <p className={`mb-4 rounded-lg px-4 py-3 text-sm ${p!.is_public ? "bg-emerald-50 text-emerald-800" : "bg-mist text-slate-600"}`}>{p!.is_public ? <>Live at <a className="break-all font-semibold underline" href={`/portfolio/${p!.slug}`} target="_blank" rel="noopener">{url}</a>. Put it on your resume and LinkedIn.</> : "Your portfolio is private. Switch on Public below to share it."}</p> : null}
      <form action={savePortfolio} className="grid items-start gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <section className="card space-y-3"><h2 className="font-bold text-navy">About you</h2>
            <label className="block"><span className="label">Your link name</span><div className="flex items-center gap-1 text-sm text-slate-500"><span className="shrink-0">/portfolio/</span><input className="input" name="slug" required pattern="[a-zA-Z0-9][a-zA-Z0-9\-]{1,38}[a-zA-Z0-9]" maxLength={40} defaultValue={p?.slug ?? slugOf(profile.full_name || "")} /></div></label>
            <label className="block"><span className="label">Headline</span><input className="input" name="headline" maxLength={120} defaultValue={p?.headline ?? ""} placeholder="e.g. DevOps engineer (fresher) | AWS, Docker, Kubernetes" /></label>
            <label className="block"><span className="label">About me</span><textarea className="input min-h-28" name="about" maxLength={2000} defaultValue={p?.about ?? ""} placeholder="Two or three lines: what you studied, what you enjoy building, the role you want." /></label>
            <label className="block"><span className="label">Skills (separate with commas)</span><input className="input" name="skills" maxLength={600} defaultValue={p?.skills ?? ""} placeholder="Linux, Git, Docker, Kubernetes, Jenkins, AWS" /></label>
          </section>
          <section className="card space-y-4"><h2 className="font-bold text-navy">Projects</h2>
            <p className="muted -mt-2 text-sm">Your approved course work with a link is added for you. Add up to three more of your own.</p>
            {[0, 1, 2].map((i) => (
              <fieldset key={i} className="grid gap-2 rounded-lg p-3 ring-1 ring-line sm:grid-cols-2"><legend className="px-1 text-xs font-semibold text-slate-500">Project {i + 1}</legend>
                <label className="block"><span className="label">Title</span><input className="input" name={`p${i}_title`} maxLength={100} defaultValue={projects[i]?.title ?? ""} /></label>
                <label className="block"><span className="label">Link (GitHub or live demo)</span><input className="input" type="url" name={`p${i}_url`} maxLength={300} defaultValue={projects[i]?.url ?? ""} placeholder="https://" /></label>
                <label className="block sm:col-span-2"><span className="label">What it does and what you used</span><input className="input" name={`p${i}_about`} maxLength={300} defaultValue={projects[i]?.about ?? ""} /></label>
                <div className="flex items-end gap-3 sm:col-span-2">{projects[i]?.image ? <img src={projects[i].image} alt="" className="h-14 w-24 shrink-0 rounded object-cover ring-1 ring-line" /> : null}
                  <div className="flex-1"><Uploader bucket="public-media" folder={`portfolio/${profile.id}`} name={`p${i}_image`} accept="image/png,image/jpeg,image/webp" label={projects[i]?.image ? "Replace the screenshot" : "Screenshot from your computer (optional)"} current={projects[i]?.image} /></div>
                  {projects[i]?.image ? <label className="flex items-center gap-1 pb-2 text-xs text-red-600"><input type="checkbox" name={`p${i}_noimage`} /> remove</label> : null}</div>
              </fieldset>))}
          </section>
        </div>
        <div className="space-y-6 xl:sticky xl:top-6">
          <section className="card space-y-3"><h2 className="font-bold text-navy">Links</h2>
            <label className="block"><span className="label">GitHub</span><input className="input" type="url" name="github_url" maxLength={300} defaultValue={p?.github_url ?? ""} placeholder="https://github.com/you" /></label>
            <label className="block"><span className="label">LinkedIn</span><input className="input" type="url" name="linkedin_url" maxLength={300} defaultValue={p?.linkedin_url ?? profile.linkedin_url ?? ""} placeholder="https://www.linkedin.com/in/you" /></label>
            <label className="block"><span className="label">Website or blog</span><input className="input" type="url" name="website_url" maxLength={300} defaultValue={p?.website_url ?? ""} placeholder="https://" /></label>
          </section>
          <section className="card space-y-2 text-sm"><h2 className="font-bold text-navy">Added for you</h2>
            <p>{extras.person?.full_name || "Your name"}{extras.person?.college ? `, ${extras.person.college}` : ""}{extras.person?.city ? `, ${extras.person.city}` : ""} <a className="text-brand-600 underline" href="/portal/profile">Edit</a></p>
            <p>{extras.certificates.length} Arka certificate{extras.certificates.length === 1 ? "" : "s"}, {extras.approved.length} approved project{extras.approved.length === 1 ? "" : "s"} with links</p>
            <p className="muted text-xs">Your email and phone are never shown.</p>
          </section>
          <section className="card space-y-3">
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="is_public" defaultChecked={p?.is_public ?? false} className="mt-0.5" /><span><b>Public.</b> Anyone with the link can see this page. Switch it off any time.</span></label>
            <button className="btn">Save portfolio</button>
          </section>
        </div>
      </form>
    </>
  );
}
