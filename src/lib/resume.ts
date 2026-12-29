import "server-only";
import { createAdminClient } from "./supabase/admin";
import { portfolioExtras } from "./portfolio";
import { siteUrl } from "./email";

// Resume builder. Contact details come from the profile (edited in Settings); the rest is one JSON object in resumes.data.
export const FIELDS = {
  education: { degree: 120, school: 120, year: 20, score: 30 },
  experience: { role: 100, org: 100, dates: 40, points: 800 },
  projects: { title: 100, link: 300, tech: 150, points: 800 },
} as const;
export const SLOTS = { education: 3, experience: 3, projects: 4 } as const;
type Rows<K extends keyof typeof FIELDS> = Record<keyof (typeof FIELDS)[K], string>[];
export type Resume = {
  headline: string; summary: string; skills: string; github: string; website: string; certs: string; achievements: string;
  education: Rows<"education">; experience: Rows<"experience">; projects: Rows<"projects">;
};

const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim() : "").slice(0, max);
const rows = <K extends keyof typeof FIELDS>(v: unknown, k: K) => (Array.isArray(v) ? v : []).slice(0, SLOTS[k])
  .map((x) => Object.fromEntries(Object.entries(FIELDS[k]).map(([f, max]) => [f, s((x as Record<string, unknown>)?.[f], max)])) as Rows<K>[number])
  .filter((x) => Object.values(x).some(Boolean));

// Anything stored or posted becomes a clean Resume: known fields only, trimmed, capped, empty rows dropped.
export function readResume(data: unknown): Resume {
  const d = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  return {
    headline: s(d.headline, 100), summary: s(d.summary, 700), skills: s(d.skills, 600), github: s(d.github, 300), website: s(d.website, 300),
    certs: s(d.certs, 600), achievements: s(d.achievements, 600),
    education: rows(d.education, "education"), experience: rows(d.experience, "experience"), projects: rows(d.projects, "projects"),
  };
}

export const lines = (t: string) => t.split("\n").map((l) => l.replace(/^[\s\-*•●▪◦·>]+/, "").trim()).filter(Boolean);

// The student's resume (or a first draft from their profile, portfolio and approved course work) with what's added for them.
export async function resumeFor(studentId: string) {
  const db = createAdminClient();
  const [{ data: row }, { data: me }, { data: pf }, extras] = await Promise.all([
    db.from("resumes").select("data, updated_at").eq("student_id", studentId).maybeSingle(),
    db.from("profiles").select("full_name, email, phone, city, linkedin_url, qualification, specialization, college, graduation_year").eq("id", studentId).maybeSingle(),
    db.from("portfolios").select("slug, headline, about, skills, projects, github_url, website_url, is_public").eq("student_id", studentId).maybeSingle(),
    portfolioExtras(studentId),
  ]);
  const own = Array.isArray(pf?.projects) ? (pf.projects as { title?: string; url?: string; about?: string }[]) : [];
  const resume = row ? readResume(row.data) : readResume({
    headline: pf?.headline, summary: pf?.about, skills: pf?.skills, github: pf?.github_url ?? "", website: pf?.website_url ?? "",
    education: me?.college || me?.qualification ? [{ degree: [me.qualification, me.specialization].filter(Boolean).join(" in "), school: me.college ?? "", year: me.graduation_year ? String(me.graduation_year) : "" }] : [],
    projects: [...own.map((p) => ({ title: p.title, link: p.url, points: p.about })), ...extras.approved.map((p) => ({ title: p.title, link: p.url }))],
  });
  return {
    resume, saved: !!row, updated: row?.updated_at ?? null,
    person: { name: me?.full_name || "Your name", email: me?.email ?? "", phone: me?.phone ?? "", city: me?.city ?? "", linkedin: me?.linkedin_url ?? "" },
    portfolio: pf?.is_public ? `${siteUrl()}/portfolio/${pf.slug}` : "",
    certificates: extras.certificates.map((c) => ({ ...c, url: `${siteUrl()}/certificate/${c.code}` })),
  };
}

// Plain text in resume order, for the ATS check (job-ready score and "Check in ATS checker").
export function resumeText(r: Awaited<ReturnType<typeof resumeFor>>) {
  const { resume: x, person: p } = r;
  const part = (title: string, body: string[]) => (body.filter(Boolean).length ? [title.toUpperCase(), ...body.filter(Boolean), ""] : []);
  return [
    p.name, x.headline, [p.email, p.phone, p.city, p.linkedin, x.github, x.website, r.portfolio].filter(Boolean).join(" | "), "",
    ...part("Summary", [x.summary]),
    ...part("Skills", lines(x.skills)),
    ...part("Experience", x.experience.flatMap((e) => [[e.role, e.org].filter(Boolean).join(", ") + (e.dates ? ` (${e.dates})` : ""), ...lines(e.points).map((l) => `- ${l}`)])),
    ...part("Projects", x.projects.flatMap((e) => [[e.title, e.tech && `(${e.tech})`, e.link].filter(Boolean).join(" "), ...lines(e.points).map((l) => `- ${l}`)])),
    ...part("Education", x.education.map((e) => [e.degree, e.school, e.year, e.score].filter(Boolean).join(", "))),
    ...part("Certifications", [...r.certificates.map((c) => `${c.course}, Arka Infotech (${c.url})`), ...lines(x.certs)]),
    ...part("Achievements", lines(x.achievements).map((l) => `- ${l}`)),
  ].join("\n").trim();
}
