import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireHr } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getContent } from "@/lib/content";
import { todayIST } from "@/lib/enquiry-query";
import PrintButton, { BackButton } from "../../receipt/[id]/PrintButton";

export const metadata: Metadata = { title: "Experience letter", robots: { index: false } };
const long = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

// Experience letter for someone leaving (HR prints it or saves it as a PDF, signs it and gives it to them).
export default async function Letter({ params }: { params: Promise<{ id: string }> }) {
  await requireHr();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = createAdminClient();
  const { data: r } = await db.from("resignations").select("user_id, last_day, status").eq("id", id).in("status", ["accepted", "done"]).maybeSingle();
  if (!r?.last_day) notFound();
  const [{ data: p }, { brand, contact }] = await Promise.all([db.from("profiles").select("full_name, email, employee_code, designation, joined_on, department_id").eq("id", r.user_id).maybeSingle(), getContent()]);
  const { data: dept } = p?.department_id ? await db.from("departments").select("name").eq("id", p.department_id).maybeSingle() : { data: null };
  const name = p?.full_name || p?.email || "";
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 print:py-0">
      <div className="mb-4 flex justify-between print:hidden"><BackButton /><PrintButton /></div>
      <article className="card space-y-5 p-10 text-[15px] leading-relaxed print:shadow-none print:ring-0">
        <header className="flex items-start justify-between border-b border-line pb-5">
          <div><img src="/assets/arka-logo.png" alt="Arka Infotech" className="h-6 w-auto" /><p className="mt-2 text-sm font-semibold">{brand.legal_name}</p>
            <p className="text-xs text-slate-500">{[contact.email, contact.phone, contact.location].filter(Boolean).join(" · ")}</p></div>
          <p className="text-sm text-slate-600">{long(todayIST())}</p>
        </header>
        <h1 className="text-center text-lg font-bold uppercase tracking-wide text-navy">Experience letter</h1>
        <p>To whom it may concern,</p>
        <p>This is to certify that <b>{name}</b>{p?.employee_code ? ` (Employee ID ${p.employee_code})` : ""} worked with {brand.legal_name} as <b>{p?.designation || "a member of our team"}</b>{dept?.name ? ` in the ${dept.name} department` : ""}{p?.joined_on ? ` from ${long(p.joined_on)}` : ""} to {long(r.last_day)}.</p>
        <p>We thank {name.split(" ")[0]} for their contribution and wish them every success in the future.</p>
        <div className="pt-10"><p>For {brand.legal_name}</p><p className="mt-12 font-semibold">Authorised signatory, HR</p></div>
      </article>
    </div>
  );
}
