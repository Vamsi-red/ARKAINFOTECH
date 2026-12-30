import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { resumeFor, SLOTS } from "@/lib/resume";
import { saveResume } from "@/app/actions/portfolio";
import { Flash, PageTitle, when } from "@/components/app/ui";

export const metadata: Metadata = { title: "Resume builder" };

const Field = ({ label, name, value, max, wide, placeholder, area }: { label: string; name: string; value: string; max: number; wide?: boolean; placeholder?: string; area?: boolean }) => (
  <label className={`block ${wide ? "sm:col-span-2" : ""}`}><span className="label">{label}</span>
    {area ? <textarea className="input min-h-24" name={name} maxLength={max} defaultValue={value} placeholder={placeholder} />
      : <input className="input" name={name} maxLength={max} defaultValue={value} placeholder={placeholder} type={name.endsWith("link") || name === "github" || name === "website" ? "url" : "text"} />}
  </label>
);

export default async function ResumeBuilder({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { profile } = await requireStudent("/portal/resume");
  const sp = await searchParams;
  const r = await resumeFor(profile.id), x = r.resume, p = r.person;
  const at = <T,>(list: T[], i: number) => list[i] ?? ({} as Partial<T>);
  return (
    <>
      <PageTitle title="Resume builder" sub="Fill it in once and get a clean one-page resume that hiring software reads well.">
        <a className="btn-ghost" href={r.saved ? "/portal/ats-checker?from=resume" : "/portal/ats-checker"}>{r.saved ? "Check in ATS checker" : "ATS checker"}</a>{r.saved ? <a className="btn" href="/resume">View and print</a> : null}
      </PageTitle>
      <Flash ok={sp.ok} error={sp.error} />
      {!r.saved ? <p className="mb-4 rounded-lg bg-mist px-4 py-3 text-sm text-slate-600">We&apos;ve started it from your profile, portfolio and approved course work. Check it, add the rest and save.</p> : null}
      <form action={saveResume} className="grid items-start gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          <section className="card grid gap-3 sm:grid-cols-2"><h2 className="font-bold text-navy sm:col-span-2">About you</h2>
            <Field label="Headline" name="headline" value={x.headline} max={100} wide placeholder="e.g. DevOps Engineer (Fresher) | AWS, Docker, Kubernetes" />
            <Field label="Summary (2 or 3 lines)" name="summary" value={x.summary} max={700} wide area placeholder="B.Tech CSE graduate trained in DevOps at Arka Infotech. Built CI/CD pipelines for 3 projects. Looking for a junior DevOps or cloud role." />
            <Field label="Skills (one group per line)" name="skills" value={x.skills} max={600} wide area placeholder={"Languages: Python, Bash\nTools: Git, Docker, Jenkins, Kubernetes\nCloud: AWS (EC2, S3, IAM)"} />
          </section>

          <section className="card space-y-4"><h2 className="font-bold text-navy">Projects</h2>
            <p className="muted -mt-2 text-sm">Start each line with an action word (Built, Deployed, Automated) and add numbers where you can.</p>
            {Array.from({ length: SLOTS.projects }, (_, i) => { const e = at(x.projects, i); return (
              <fieldset key={i} className="grid gap-2 rounded-lg p-3 ring-1 ring-line sm:grid-cols-2"><legend className="px-1 text-xs font-semibold text-slate-500">Project {i + 1}</legend>
                <Field label="Title" name={`prj${i}_title`} value={e.title ?? ""} max={100} />
                <Field label="Tools used" name={`prj${i}_tech`} value={e.tech ?? ""} max={150} placeholder="Jenkins, Docker, AWS EC2" />
                <Field label="Link (GitHub or live demo)" name={`prj${i}_link`} value={e.link ?? ""} max={300} wide placeholder="https://" />
                <Field label="What you did (one point per line)" name={`prj${i}_points`} value={e.points ?? ""} max={800} wide area placeholder={"Built a Jenkins pipeline that tests and deploys a Flask app on every push\nCut deploy time from 20 minutes to 4 with Docker images"} />
              </fieldset>); })}
          </section>

          <section className="card space-y-4"><h2 className="font-bold text-navy">Internships and work</h2>
            <p className="muted -mt-2 text-sm">Leave these empty if you haven&apos;t had one yet; projects count for freshers.</p>
            {Array.from({ length: SLOTS.experience }, (_, i) => { const e = at(x.experience, i); return (
              <fieldset key={i} className="grid gap-2 rounded-lg p-3 ring-1 ring-line sm:grid-cols-3"><legend className="px-1 text-xs font-semibold text-slate-500">Role {i + 1}</legend>
                <Field label="Role" name={`exp${i}_role`} value={e.role ?? ""} max={100} placeholder="DevOps intern" />
                <Field label="Company" name={`exp${i}_org`} value={e.org ?? ""} max={100} />
                <Field label="Dates" name={`exp${i}_dates`} value={e.dates ?? ""} max={40} placeholder="Jun 2026 - Aug 2026" />
                <label className="block sm:col-span-3"><span className="label">What you did (one point per line)</span><textarea className="input min-h-20" name={`exp${i}_points`} maxLength={800} defaultValue={e.points ?? ""} /></label>
              </fieldset>); })}
          </section>

          <section className="card space-y-4"><h2 className="font-bold text-navy">Education</h2>
            {Array.from({ length: SLOTS.education }, (_, i) => { const e = at(x.education, i); return (
              <fieldset key={i} className="grid gap-2 rounded-lg p-3 ring-1 ring-line sm:grid-cols-4"><legend className="px-1 text-xs font-semibold text-slate-500">{i ? `Earlier study ${i}` : "Latest"}</legend>
                <div className="sm:col-span-2"><Field label="Degree or class" name={`edu${i}_degree`} value={e.degree ?? ""} max={120} placeholder={i ? "Class 12 (MPC)" : "B.Tech in Computer Science"} /></div>
                <Field label="Year" name={`edu${i}_year`} value={e.year ?? ""} max={20} placeholder="2026" />
                <Field label="Marks" name={`edu${i}_score`} value={e.score ?? ""} max={30} placeholder="7.8 CGPA / 86%" />
                <div className="sm:col-span-4"><Field label="College or school" name={`edu${i}_school`} value={e.school ?? ""} max={120} /></div>
              </fieldset>); })}
          </section>
        </div>

        <div className="space-y-6 xl:sticky xl:top-6">
          <section className="card space-y-2 text-sm"><h2 className="font-bold text-navy">Contact (from your profile)</h2>
            <p className="font-semibold text-navy">{p.name}</p>
            <p className="text-slate-600">{[p.email, p.phone, p.city].filter(Boolean).join(" · ") || "No contact details yet"}</p>
            <p className="text-slate-600">{p.linkedin || <span className="text-amber-700">No LinkedIn link yet</span>}</p>
            {!p.phone ? <p className="text-amber-700">Add your phone number: recruiters call freshers.</p> : null}
            <a className="text-brand-600 underline" href="/portal/profile">Edit in Settings</a>
          </section>
          <section className="card space-y-3"><h2 className="font-bold text-navy">Links</h2>
            <Field label="GitHub" name="github" value={x.github} max={300} placeholder="https://github.com/you" />
            <Field label="Website or blog" name="website" value={x.website} max={300} placeholder="https://" />
            <p className="muted text-xs">{r.portfolio ? "Your public portfolio link is added for you." : <>Make your <a className="underline" href="/portal/portfolio">portfolio</a> public and its link is added too.</>}</p>
          </section>
          <section className="card space-y-3"><h2 className="font-bold text-navy">Certifications</h2>
            {r.certificates.length ? <ul className="text-sm text-slate-700">{r.certificates.map((c) => <li key={c.code}>{c.course}, Arka Infotech <span className="muted text-xs">(added for you, with a verify link)</span></li>)}</ul> : <p className="muted text-sm">Your Arka certificates are added here when you complete a course.</p>}
            <Field label="Other certifications (one per line)" name="certs" value={x.certs} max={600} area placeholder="AWS Certified Cloud Practitioner (2026)" />
          </section>
          <section className="card space-y-3"><h2 className="font-bold text-navy">Achievements</h2>
            <Field label="One per line" name="achievements" value={x.achievements} max={600} area placeholder={"2nd place, college hackathon (2025)\nSolved 150+ problems on LeetCode"} />
          </section>
          <section className="card space-y-2">
            <button className="btn w-full justify-center">Save resume</button>
            {r.updated ? <p className="muted text-center text-xs">Last saved {when(r.updated)}</p> : null}
          </section>
        </div>
      </form>
    </>
  );
}
