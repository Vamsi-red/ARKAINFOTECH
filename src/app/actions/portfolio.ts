"use server";
import { redirect } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const str = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").trim().slice(0, max);
const link = (f: FormData, k: string) => { const v = str(f, k, 300); return /^https:\/\/[^\s]+\.[^\s]+$/.test(v) ? v : null; };
const go = (msg: string, kind: "ok" | "error" = "ok"): never => redirect(`/portal/portfolio?${kind}=${encodeURIComponent(msg)}`);

// Portfolio builder: the student's own row (RLS), shown publicly at /portfolio/<slug> only when they switch it on.
export async function savePortfolio(form: FormData) {
  const { profile } = await requireStudent("/portal/portfolio");
  const slug = str(form, "slug", 40).toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) go("Your link name needs 3 to 40 letters, numbers or dashes, like priya-sharma.", "error");
  for (const k of ["github_url", "linkedin_url", "website_url"]) if (str(form, k, 300) && !link(form, k)) go("Links must start with https://", "error");
  const projects = [0, 1, 2].map((i) => ({ title: str(form, `p${i}_title`, 100), url: link(form, `p${i}_url`) ?? "", about: str(form, `p${i}_about`, 300) })).filter((p) => p.title);
  const { error } = await (await createClient()).from("portfolios").upsert({
    student_id: profile.id, slug, headline: str(form, "headline", 120), about: str(form, "about", 2000), skills: str(form, "skills", 600), projects,
    github_url: link(form, "github_url"), linkedin_url: link(form, "linkedin_url"), website_url: link(form, "website_url"), is_public: form.get("is_public") === "on", updated_at: new Date().toISOString(),
  });
  if (error) go(error.code === "23505" ? "That link name is taken. Try another." : "Could not save. Please try again.", "error");
  go(form.get("is_public") === "on" ? "Saved. Your portfolio is live: share the link below." : "Saved. Switch on Public when you're ready to share it.");
}
