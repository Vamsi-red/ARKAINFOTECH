import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { portfolioExtras } from "@/lib/portfolio";

type Props = { params: Promise<{ slug: string }> };
// Public on purpose: a student's portfolio, only while they keep it switched on. No email or phone.
const load = async (slug: string) => /^[a-z0-9-]{3,40}$/.test(slug) ? (await createAdminClient().from("portfolios").select("*").eq("slug", slug).eq("is_public", true).maybeSingle()).data : null;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await load((await params).slug);
  return { title: p ? `${p.headline || "Portfolio"}` : "Portfolio", robots: { index: false } };
}

export default async function Portfolio({ params }: Props) {
  const p = await load((await params).slug);
  if (!p) notFound();
  const { person, certificates, approved } = await portfolioExtras(p.student_id);
  const mine = (Array.isArray(p.projects) ? p.projects as { title: string; url?: string; about?: string; image?: string }[] : []).filter((x) => x?.title);
  const skills = p.skills.split(",").map((s) => s.trim()).filter(Boolean);
  const study = [person?.qualification && person.specialization ? `${person.qualification} in ${person.specialization}` : person?.qualification, person?.college, person?.graduation_year].filter(Boolean).join(", ");
  const links = [["GitHub", p.github_url], ["LinkedIn", p.linkedin_url], ["Website", p.website_url]].filter((l): l is [string, string] => !!l[1]);
  return (
    <div className="min-h-screen bg-mist px-4 py-10">
      <main className="mx-auto max-w-3xl space-y-5">
        <header className="card">
          <h1 className="text-3xl font-bold text-navy">{person?.full_name || "Arka student"}</h1>
          {p.headline ? <p className="mt-1 text-lg text-slate-700">{p.headline}</p> : null}
          <p className="muted mt-1 text-sm">{[study, person?.city].filter(Boolean).join(" · ")}</p>
          {links.length ? <p className="mt-3 flex flex-wrap gap-4 text-sm">{links.map(([label, href]) => <a key={label} className="font-semibold text-brand-600 underline" href={href} target="_blank" rel="noopener noreferrer nofollow">{label}</a>)}</p> : null}
        </header>
        {p.about ? <section className="card"><h2 className="font-bold text-navy">About</h2><p className="mt-2 whitespace-pre-line text-slate-700">{p.about}</p></section> : null}
        {skills.length ? <section className="card"><h2 className="font-bold text-navy">Skills</h2><ul className="mt-3 flex flex-wrap gap-2">{skills.map((s) => <li key={s} className="pill bg-blue-50 text-brand-600">{s}</li>)}</ul></section> : null}
        {mine.length || approved.length ? <section className="card"><h2 className="font-bold text-navy">Projects</h2>
          <ul className="mt-3 space-y-4">
            {mine.map((x, i) => <li key={`m${i}`}>{x.image ? <img src={x.image} alt={`Screenshot of ${x.title}`} className="mb-2 max-h-72 w-full rounded-lg object-cover object-top ring-1 ring-line" /> : null}<p className="font-semibold text-ink">{x.url ? <a className="hover:text-brand-600 hover:underline" href={x.url} target="_blank" rel="noopener noreferrer nofollow">{x.title}</a> : x.title}</p>{x.about ? <p className="text-sm text-slate-600">{x.about}</p> : null}</li>)}
            {approved.map((x, i) => <li key={`a${i}`}><p className="font-semibold text-ink"><a className="hover:text-brand-600 hover:underline" href={x.url} target="_blank" rel="noopener noreferrer nofollow">{x.title}</a></p><p className="text-sm text-slate-600">{x.project ? "Course project" : "Course assignment"}, reviewed and approved by an Arka Infotech trainer</p></li>)}
          </ul></section> : null}
        {certificates.length ? <section className="card"><h2 className="font-bold text-navy">Certificates</h2>
          <ul className="mt-3 space-y-2 text-sm">{certificates.map((c) => <li key={c.code} className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-ink">{c.course}</span><a className="text-brand-600 underline" href={`/certificate/${c.code}`} target="_blank" rel="noopener">Verify certificate</a></li>)}</ul></section> : null}
        <footer className="pt-2 text-center text-xs text-slate-500"><a href="/" className="inline-flex items-center gap-2"><img src="/assets/arka-logo.png" alt="Arka Infotech" className="h-4 w-auto" />Trained at Arka Infotech</a></footer>
      </main>
    </div>
  );
}
