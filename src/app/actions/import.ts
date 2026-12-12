"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminWrite } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { mapHeaders, parseCsv } from "@/lib/csv";
import { ownerPicker } from "@/lib/assign";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (msg: string, kind = "error"): never => redirect(`/admin/enquiries/import?${kind}=${encodeURIComponent(msg)}`);

// Bulk-add leads from a CSV (college visits, Google Forms, Excel). Skips rows without a name/phone and phones we already have.
export async function importLeads(form: FormData) {
  await requireAdminWrite();
  const text = str(form, "csv");
  if (!text) back("Choose a CSV file first.");
  if (text.length > 900_000) back("That file is too big. Split it into files of about 2,000 rows.");
  const rows = parseCsv(text);
  if (rows.length < 2) back("The file has no rows under the header.");
  const h = mapHeaders(rows[0]);
  if (h.name < 0 || h.phone < 0) back("Couldn't find the Name and Phone columns. Check the first row has headings like “Name” and “Phone”.");
  const channel = (str(form, "channel").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "import").slice(0, 30);
  const sb = await createClient();
  const [{ data: courses }, { data: known }] = await Promise.all([
    sb.from("courses").select("id, title, slug"),
    sb.from("enquiries").select("phone").limit(20000),
  ]);
  const digits = (p: string) => p.replace(/\D/g, "").slice(-10);
  const seen = new Set((known ?? []).map((k) => digits(k.phone)));
  const fallback = str(form, "course_id");
  const findCourse = (v: string) => {
    const t = v.trim().toLowerCase();
    if (!t) return (courses ?? []).find((c) => c.id === fallback) ?? null;
    const exact = (courses ?? []).find((c) => c.title.toLowerCase() === t || c.slug === t);
    if (exact) return exact;
    const near = (courses ?? []).filter((c) => c.title.toLowerCase().includes(t) || t.includes(c.title.toLowerCase()));
    return near.length === 1 ? near[0] : null; // "DevOps" fits two courses: keep their words as the label instead of guessing
  };
  const pick = await ownerPicker();
  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  let noName = 0, badPhone = 0, dup = 0;
  const out = [];
  for (const r of rows.slice(1, 2001)) {
    const name = cell(r, h.name).slice(0, 120), phone = cell(r, h.phone).replace(/[^\d+\s-]/g, "").trim().slice(0, 20);
    if (!name) { noName++; continue; }
    if (digits(phone).length < 10) { badPhone++; continue; }
    if (seen.has(digits(phone))) { dup++; continue; }
    seen.add(digits(phone));
    const email = cell(r, h.email).toLowerCase();
    const courseText = cell(r, h.course), c = findCourse(courseText);
    out.push({
      name, phone, email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email.slice(0, 200) : null,
      college: cell(r, h.college).slice(0, 160) || null, course_id: c?.id ?? null, course_label: c?.title ?? (courseText.slice(0, 120) || null),
      message: cell(r, h.message).slice(0, 2000) || null, source: "import", channel, owner_id: pick(c?.id),
    });
  }
  for (let i = 0; i < out.length; i += 500) {
    const { error } = await sb.from("enquiries").insert(out.slice(i, i + 500));
    if (error) back(`Stopped after ${i} rows: ${error.message}`);
  }
  revalidatePath("/admin/enquiries");
  const skipped = [dup && `${dup} already in leads`, badPhone && `${badPhone} without a valid phone`, noName && `${noName} without a name`].filter(Boolean).join(", ");
  redirect(`/admin/enquiries?view=list&source=import&ok=${encodeURIComponent(`Imported ${out.length} lead${out.length === 1 ? "" : "s"}.${skipped ? ` Skipped ${skipped}.` : ""}`)}`);
}
