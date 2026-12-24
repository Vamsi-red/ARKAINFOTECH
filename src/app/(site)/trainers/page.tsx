import type { Metadata } from "next";
import { pageMeta } from "@/lib/content";
import { notFound } from "next/navigation";
import { getCourses, getTrainers } from "@/lib/catalog";
import { createClient } from "@/lib/supabase/server";
import { Crumbs, PageHead } from "@/components/site/ui";
import { Cta, Trainers } from "@/components/site/sections";

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta("trainers", { title: "Trainers", description: "Meet the Arka Infotech trainers: working professionals who teach Data Science, DevOps, Full Stack, Cloud and Cyber Security." });
}

// Only exists once at least one trainer is shown on the website (Admin → Trainers).
export default async function TrainersPage() {
  const [trainers, courses] = await Promise.all([getTrainers(), getCourses()]);
  if (!trainers.length) notFound();
  // which published courses each trainer teaches
  const { data: links } = await (await createClient()).from("course_trainers").select("trainer_id, course_id");
  const title = new Map(courses.map((c) => [c.id, c.title]));
  const teaches = new Map<string, string[]>();
  for (const l of links ?? []) { const t = title.get(l.course_id); if (t) teaches.set(l.trainer_id, [...(teaches.get(l.trainer_id) ?? []), t]); }
  return (
    <>
      <Crumbs items={[["Trainers"]]} />
      <PageHead eyebrow="Trainers" title="Learn from working professionals"
        lede={`${trainers.length} trainer${trainers.length === 1 ? "" : "s"} who use these tools at work every day, and teach through hands-on labs and live projects.`} />
      <Trainers trainers={trainers} title="Meet the team" teaches={teaches} />
      <Cta />
    </>
  );
}
