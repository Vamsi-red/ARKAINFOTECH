"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlacement } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const back = (msg: string, kind = "ok"): never => redirect(`/placement-cell/placed?${kind}=${encodeURIComponent(msg)}`);

export async function savePlacement(form: FormData) {
  await requirePlacement();
  const id = str(form, "id"), sb = await createClient();
  let name = str(form, "name").slice(0, 120);
  const student = str(form, "student_id"), course = str(form, "course_id"), li = str(form, "linkedin_url"), date = str(form, "offer_date");
  if (!name && isId(student)) name = (await createAdminClient().from("profiles").select("full_name").eq("id", student).maybeSingle()).data?.full_name ?? "";
  if (!name || !str(form, "company")) back("Student name and company are required.", "error");
  if (li && !/^https:\/\/\S+$/.test(li)) back("The LinkedIn link must start with https://", "error");
  const photo = str(form, "photo_url");
  if (photo && !/^https?:\/\/\S+$/.test(photo)) back("The photo must be an uploaded image or a full link (https://…)", "error");
  const logo = str(form, "company_logo_url");
  if (logo && !/^https?:\/\/\S+$/.test(logo)) back("The company logo must be an uploaded image or a full link (https://…)", "error");
  const row = {
    name, student_id: isId(student) ? student : null, course_id: isId(course) ? course : null, company: str(form, "company").slice(0, 120), role: str(form, "role").slice(0, 120),
    kind: str(form, "kind") === "internship" ? "internship" : "job", offer_date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
    salary_band: str(form, "salary_band").slice(0, 40) || null, linkedin_url: li || null, photo_url: photo || null, company_logo_url: logo || null, public: form.get("public") === "on",
  };
  const { error } = id && isId(id) ? await sb.from("placements").update(row).eq("id", id) : await sb.from("placements").insert(row);
  if (error) back(error.message, "error");
  revalidatePath("/", "layout");
  back(id ? "Placement saved." : "Placement added.");
}
export async function deletePlacement(form: FormData) {
  await requirePlacement();
  const id = str(form, "id");
  if (isId(id)) await (await createClient()).from("placements").delete().eq("id", id);
  revalidatePath("/", "layout");
  back("Placement removed.");
}
