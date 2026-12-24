import type { Metadata } from "next";
import { requireEditor } from "@/lib/auth";
import type { Area } from "./area";
import { createClient } from "@/lib/supabase/server";
import { Flash, PageTitle } from "@/components/app/ui";
import CourseForm from "./CourseForm";

export const metadata: Metadata = { title: "New course" };

export async function NewCourse({ searchParams, base }: { searchParams: Promise<{ error?: string }>; base: Area }) {
  const { profile } = await requireEditor(base);
  const sb = await createClient();
  const [{ data: tracks }, { data: trainers }] = await Promise.all([sb.from("tracks").select("*").order("sort_order"), sb.from("trainers").select("*").order("sort_order")]);
  return (
    <>
      <PageTitle title="New course" sub={<a className="underline" href={`${base}/courses`}>← All courses</a>} />
      <Flash error={(await searchParams).error} />
      <CourseForm base={base} canPublish={profile.role === "admin"} tracks={tracks ?? []} trainers={trainers ?? []} assigned={[]} />
    </>
  );
}
