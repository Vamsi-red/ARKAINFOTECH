import type { Metadata } from "next";
import { requireOps } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Flash, PageTitle, paise } from "@/components/app/ui";
import Confirm from "@/components/app/Confirm";
import { feeLinks } from "@/lib/register";
import { getRules } from "@/lib/sales-team";
import { setAgreedFee } from "@/app/actions/register";
import { dayLabel } from "@/lib/periods";

export const metadata: Metadata = { title: "Student fees" };

// Students who had a course before agreed fees existed: set the fee they agreed (once; an admin can change it). What they
// already paid counts; the rest shows as a balance in their portal and on Fee dues, and they keep the course meanwhile.
// ponytail: one list of every active enrolment (500 max); add a search when there are that many.
export default async function StudentFees({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ isAdmin }, sp] = await Promise.all([requireOps(), searchParams]);
  const db = createAdminClient(); // role checked above
  const [{ data: enr }, links, { discount_pct }, { data: pays }] = await Promise.all([
    db.from("enrolments").select("student_id, course_id, profiles!enrolments_student_id_fkey(full_name, email, phone), courses(title, fee)").eq("status", "active").order("created_at", { ascending: false }).limit(500),
    feeLinks(), getRules(),
    db.from("payments").select("student_id, course_id, amount, gst_amount").eq("status", "paid").eq("renewal", false).is("link_code", null),
  ]);
  const one = links.filter((l) => l.courseIds.length === 1), linkOf = (sid: string, cid: string) => one.find((l) => l.studentId === sid && l.courseIds[0] === cid);
  const { data: meta } = one.length ? await db.from("registration_links").select("code, created_by, created_at, approved_by").in("code", one.map((l) => l.code)) : { data: [] };
  const staff = [...new Set((meta ?? []).flatMap((m) => [m.created_by, m.approved_by]).filter((x): x is string => !!x))];
  const { data: names } = staff.length ? await db.from("profiles").select("id, full_name").in("id", staff) : { data: [] };
  const nm = (id: string | null) => names?.find((p) => p.id === id)?.full_name ?? "someone";
  const paidBefore = (sid: string, cid: string) => (pays ?? []).filter((p) => p.student_id === sid && p.course_id === cid).reduce((a, p) => a + p.amount - p.gst_amount, 0);
  const rows = enr ?? [], seen = new Set<string>();
  const form = (sid: string, cid: string, list: number, now?: number) => (
    <form action={setAgreedFee} className="mt-2 grid gap-2 text-sm">
      <input type="hidden" name="student_id" value={sid} /><input type="hidden" name="course_id" value={cid} />
      <label><span className="label">Agreed course fee (₹, before GST)</span><input className="input !h-9" name="fee" type="number" min={1} step="1" required defaultValue={(now ?? list) / 100 || undefined} /></label>
      {discount_pct && list ? <span className="muted text-xs">{isAdmin ? "Any amount (you're an admin)." : `Lowest ${paise(Math.ceil(list * (1 - discount_pct / 100)))}; lower needs an admin.`}</span> : null}
      <label><span className="label">Balance due by (optional)</span><input className="input !h-9" name="due_on" type="date" /></label>
      <Confirm message="Save this agreed fee? Payments already made for this course count towards it, its unpaid instalments become one balance, and only an admin can change the fee later." className="btn !py-1.5">Save agreed fee</Confirm>
    </form>);
  return (
    <>
      <PageTitle title="Student fees" sub="For students who enrolled before agreed fees: set the course fee they agreed. What they paid counts; the rest shows in their portal as a balance to pay online. They keep their course." />
      <Flash ok={sp.ok} error={sp.error} />
      {rows.length ? <div className="card overflow-x-auto p-0"><table className="table">
        <thead><tr><th>Student</th><th>Course</th><th>Listed</th><th>Agreed fee</th><th>Paid</th><th>Balance</th><th></th></tr></thead>
        <tbody>{rows.map((e) => {
          const l = linkOf(e.student_id, e.course_id), m = meta?.find((x) => x.code === l?.code), list = (e.courses?.fee ?? 0) * 100, first = !seen.has(e.student_id);
          seen.add(e.student_id);
          return (
            <tr key={`${e.student_id}-${e.course_id}`} id={first ? `s-${e.student_id}` : undefined} className="scroll-mt-6 align-top">
              <td><b className="text-navy">{e.profiles?.full_name || e.profiles?.email}</b><p className="muted text-xs">{e.profiles?.phone ?? e.profiles?.email}</p></td>
              <td>{e.courses?.title}</td><td>{paise(list)}</td>
              <td>{l ? <b>{paise(l.fee)}</b> : <span className="muted">Not set</span>}</td>
              <td>{paise(l ? l.paid : paidBefore(e.student_id, e.course_id))}</td>
              <td className={l?.balance ? "font-semibold text-amber-800" : undefined}>{l ? paise(l.balance) : "-"}</td>
              <td className="min-w-56">{l ? <>
                <p className="muted text-xs">Set{m?.created_by ? ` by ${nm(m.created_by)}` : ""}{m ? `, ${dayLabel(m.created_at.slice(0, 10))}` : ""}{m?.approved_by ? ` · changed by ${nm(m.approved_by)}` : ""}</p>
                {isAdmin ? <details className="mt-1"><summary className="cursor-pointer text-sm text-brand-600 underline">Change</summary>{form(e.student_id, e.course_id, list, l.fee)}</details>
                  : <p className="muted text-xs">Only an admin can change it.</p>}</>
                : <details><summary className="cursor-pointer text-sm font-semibold text-brand-600 underline">Set agreed fee</summary>{form(e.student_id, e.course_id, list)}</details>}</td>
            </tr>);
        })}</tbody></table></div> : <p className="muted card text-center">No students with a course yet.</p>}
    </>
  );
}
