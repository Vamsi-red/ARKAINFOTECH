import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageTitle, day, Downloads } from "@/components/app/ui";

export const metadata: Metadata = { title: "Students" };

export default async function Students({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdmin();
  const { q = "" } = await searchParams;
  const sb = await createClient();
  let query = sb.from("profiles").select("*, enrolments(status), payments!payments_student_id_fkey(amount, status)").eq("role", "student").order("created_at", { ascending: false }).limit(500);
  const term = q.replace(/[%,()*\\]/g, " ").trim().slice(0, 80);
  if (term) query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%,student_code.ilike.%${term}%`);
  const { data } = await query;
  return (
    <>
      <PageTitle title="Students" sub={`${data?.length ?? 0} student${data?.length === 1 ? "" : "s"}`}><div className="flex gap-2"><Downloads href={`/admin/students/export${term ? `?q=${encodeURIComponent(term)}` : ""}`} label="Export CSV" /></div></PageTitle>
      <form className="card mb-6 flex gap-3" method="get"><input className="input" name="q" defaultValue={q} placeholder="Search name, email or phone" aria-label="Search students" /><button className="btn">Search</button></form>
      <div className="card overflow-x-auto p-0"><table className="table">
        <thead><tr><th>Student</th><th>Phone</th><th>Joined</th><th>Courses</th><th>Paid</th><th></th></tr></thead>
        <tbody>{(data ?? []).map((s) => (
          <tr key={s.id}>
            <td><p className="font-semibold">{s.full_name || "-"}</p><p className="muted">{s.email}{s.student_code ? <span className="font-mono"> · {s.student_code}</span> : null}</p></td>
            <td>{s.phone ?? "-"}</td><td className="whitespace-nowrap">{day(s.created_at)}</td>
            <td>{s.enrolments.filter((e) => e.status === "active").length}</td>
            <td>₹{(s.payments.filter((p) => p.status === "paid").reduce((a, p) => a + p.amount, 0) / 100).toLocaleString("en-IN")}</td>
            <td><a className="text-sm font-semibold text-brand-600 underline" href={`/admin/students/${s.id}`}>Manage</a></td>
          </tr>
        ))}</tbody></table>
        {!data?.length ? <p className="muted p-6 text-center">No students yet.</p> : null}</div>
    </>
  );
}
