"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminWrite } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (msg: string, kind: "ok" | "error" = "ok"): never => redirect(`/admin/templates?${kind}=${encodeURIComponent(msg)}`);
const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);

export async function saveTemplate(form: FormData) {
  await requireAdminWrite();
  const id = str(form, "id"), name = str(form, "name").slice(0, 80), body = str(form, "body").slice(0, 1000), subject = str(form, "subject").slice(0, 150) || null;
  if (!name || !body) back("Give the template a name and a message.", "error");
  const sb = await createClient();
  const { error } = id && isId(id)
    ? await sb.from("message_templates").update({ name, body, subject }).eq("id", id)
    : await sb.from("message_templates").insert({ name, body, subject, sort_order: 999 });
  if (error) back(error.message, "error");
  revalidatePath("/admin", "layout");
  back(id ? "Template saved." : "Template added.");
}

export async function deleteTemplate(form: FormData) {
  await requireAdminWrite();
  const id = str(form, "id");
  if (isId(id)) await (await createClient()).from("message_templates").delete().eq("id", id);
  revalidatePath("/admin", "layout");
  back("Template deleted.");
}

export async function reorderTemplates(form: FormData) {
  await requireAdminWrite();
  const ids = str(form, "ids").split(",").filter(isId).slice(0, 100);
  const sb = await createClient();
  await Promise.all(ids.map((id, i) => sb.from("message_templates").update({ sort_order: i + 1 }).eq("id", id)));
  back("Order saved.");
}
