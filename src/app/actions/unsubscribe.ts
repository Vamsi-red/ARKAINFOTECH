"use server";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { readSigned } from "@/lib/signed";

export async function unsubscribe(form: FormData) {
  const token = String(form.get("token") ?? ""), email = readSigned("unsub", token);
  if (!email) redirect("/");
  await createAdminClient().from("email_optouts").upsert({ email: email!.toLowerCase() }, { ignoreDuplicates: true });
  redirect(`/unsubscribe/${encodeURIComponent(token)}?done=1`);
}
