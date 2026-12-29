import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { lines, resumeFor } from "@/lib/resume";
import PrintButton, { BackButton } from "@/app/(app)/receipt/[id]/PrintButton";

export const metadata: Metadata = { title: "My resume", robots: { index: false } };

const bare = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
const H = ({ children }: { children: React.ReactNode }) => <h2 className="mb-1.5 mt-4 border-b border-slate-300 pb-0.5 text-[11pt] font-bold uppercase tracking-wider text-navy">{children}</h2>;
const Points = ({ text }: { text: string }) => { const l = lines(text); return l.length ? <ul className="ml-4 list-disc">{l.map((x, i) => <li key={i}>{x}</li>)}</ul> : null; };

// The student's resume on one A4 page: one column of plain text and simple rules, so applicant tracking systems read it cleanly.
export default async function ResumePrint() {
  const { user, profile } = await getSession();
  if (!user || !profile) redirect("/login?next=/resume");
  const r = await resumeFor(profile.id), x = r.resume, p = r.person;
  const links = [p.linkedin, x.github, x.website, r.portfolio].filter(Boolean);
  return (
    <div className="mx-auto max-w-[210mm] px-4 py-8 print:max-w-none print:p-0">
      <style>{"@page{size:A4;margin:12mm 14mm}@media print{html,body{background:#fff}}"}</style>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden"><BackButton />
        <span className="muted text-sm">{r.saved ? "In the print window choose Save as PDF, then upload it under Profile, Documents." : "This is a first draft. Fill it in on the Resume builder."}</span>
        <PrintButton label="Print or save PDF" /></div>
      <article className="bg-white text-[10pt] leading-snug text-slate-900 shadow-sm ring-1 ring-slate-200 print:shadow-none print:ring-0 p-[12mm_14mm] print:p-0 [&_a]:text-inherit">
        <header className="text-center">
          <h1 className="text-[20pt] font-bold leading-tight text-navy">{p.name}</h1>
          {x.headline ? <p className="text-[11pt] font-semibold text-slate-700">{x.headline}</p> : null}
          <p className="mt-1">{[p.email, p.phone, p.city].filter(Boolean).join("  |  ")}</p>
          {links.length ? <p>{links.map((l, i) => <span key={l}>{i ? "  |  " : ""}<a href={l}>{bare(l)}</a></span>)}</p> : null}
        </header>
        {x.summary ? <><H>Summary</H><p>{x.summary}</p></> : null}
        {lines(x.skills).length ? <><H>Skills</H>{lines(x.skills).map((l) => { const [k, ...v] = l.split(":"); return <p key={l}>{v.length ? <><b>{k}:</b>{v.join(":")}</> : l}</p>; })}</> : null}
        {x.experience.length ? <><H>Experience</H>{x.experience.map((e, i) => (
          <div key={i} className="mb-2"><p className="flex justify-between gap-4"><b>{[e.role, e.org].filter(Boolean).join(", ")}</b><span className="shrink-0">{e.dates}</span></p><Points text={e.points} /></div>))}</> : null}
        {x.projects.length ? <><H>Projects</H>{x.projects.map((e, i) => (
          <div key={i} className="mb-2"><p><b>{e.title}</b>{e.tech ? ` | ${e.tech}` : ""}{e.link ? <> | <a href={e.link}>{bare(e.link)}</a></> : null}</p><Points text={e.points} /></div>))}</> : null}
        {x.education.length ? <><H>Education</H>{x.education.map((e, i) => (
          <p key={i} className="flex justify-between gap-4"><span><b>{e.degree}</b>{e.school ? `, ${e.school}` : ""}{e.score ? ` | ${e.score}` : ""}</span><span className="shrink-0">{e.year}</span></p>))}</> : null}
        {r.certificates.length || lines(x.certs).length ? <><H>Certifications</H><ul className="ml-4 list-disc">
          {r.certificates.map((c) => <li key={c.code}>{c.course}, Arka Infotech | <a href={c.url}>{bare(c.url)}</a></li>)}
          {lines(x.certs).map((l) => <li key={l}>{l}</li>)}</ul></> : null}
        {lines(x.achievements).length ? <><H>Achievements</H><Points text={x.achievements} /></> : null}
      </article>
    </div>
  );
}
