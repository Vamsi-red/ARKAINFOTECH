"use server";
import { redirect } from "next/navigation";
import { isOurImage } from "@/lib/media";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { FIELDS, SLOTS, readResume } from "@/lib/resume";

const str = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);
const link = (f: FormData, k: string) => { const v = str(f, k, 300); return /^https:\/\/[^\s]+\.[^\s]+$/.test(v) ? v : null; };
const go = (msg: string, kind: "ok" | "error" = "ok"): never => redirect(`/portal/portfolio?${kind}=${encodeURIComponent(msg)}`);

// Portfolio builder: the student's own row (RLS), shown publicly at /portfolio/<slug> only when they switch it on.
export async function savePortfolio(form: FormData) {
  const { profile } = await requireStudent("/portal/portfolio");
  const slug = str(form, "slug", 40).toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) go("Your link name needs 3 to 40 letters, numbers or dashes, like priya-sharma.", "error");
  for (const k of ["github_url", "linkedin_url", "website_url"]) if (str(form, k, 300) && !link(form, k)) go("Links must start with https://", "error");
  const shot = (i: number) => { const u = str(form, `p${i}_image`, 500); return form.get(`p${i}_noimage`) !== "on" && isOurImage(u, `portfolio/${profile.id}`) ? u : ""; };
  const projects = [0, 1, 2].map((i) => ({ title: str(form, `p${i}_title`, 100), url: link(form, `p${i}_url`) ?? "", about: str(form, `p${i}_about`, 300), image: shot(i) })).filter((p) => p.title);
  const { error } = await (await createClient()).from("portfolios").upsert({
    student_id: profile.id, slug, headline: str(form, "headline", 120), about: str(form, "about", 2000), skills: str(form, "skills", 600), projects,
    github_url: link(form, "github_url"), linkedin_url: link(form, "linkedin_url"), website_url: link(form, "website_url"), is_public: form.get("is_public") === "on", updated_at: new Date().toISOString(),
  });
  if (error) go(error.code === "23505" ? "That link name is taken. Try another." : "Could not save. Please try again.", "error");
  go(form.get("is_public") === "on" ? "Saved. Your portfolio is live: share the link below." : "Saved. Switch on Public when you're ready to share it.");
}

// Resume builder: the student's own row (RLS). Rows of the form come in as edu0_degree, exp1_points, prj2_link and so on.
export async function saveResume(form: FormData) {
  const { profile } = await requireStudent("/portal/resume");
  const back = (msg: string, kind: "ok" | "error" = "ok"): never => redirect(`/portal/resume?${kind}=${encodeURIComponent(msg)}`);
  const group = (key: keyof typeof FIELDS, prefix: string) => Array.from({ length: SLOTS[key] }, (_, i) => Object.fromEntries(Object.keys(FIELDS[key]).map((f) => [f, String(form.get(`${prefix}${i}_${f}`) ?? "")])));
  const data = readResume({
    ...Object.fromEntries(["headline", "summary", "skills", "github", "website", "certs", "achievements"].map((k) => [k, String(form.get(k) ?? "")])),
    education: group("education", "edu"), experience: group("experience", "exp"), projects: group("projects", "prj"),
  });
  const bad = [data.github, data.website, ...data.projects.map((p) => p.link)].some((u) => u && !/^https:\/\/[^\s]+\.[^\s]+$/.test(u));
  if (bad) back("Links must start with https://", "error");
  const { error } = await (await createClient()).from("resumes").upsert({ student_id: profile.id, data, updated_at: new Date().toISOString() });
  if (error) back("Could not save. Please try again.", "error");
  back("Saved. Open View and print to see it on one page.");
}
