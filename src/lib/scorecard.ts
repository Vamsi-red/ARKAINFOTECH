import "server-only";
import { createAdminClient } from "./supabase/admin";

export type Score = { id: string; name: string; role: string; leads: number; contacted: number; enrolled: number; lost: number; revenue: number };

// Per-owner results for leads received since `from`. Revenue = payments since `from` for courses on leads they won.
// Uses the service client, so callers must already have checked who may see whose numbers.
export async function scorecard(from: string, only?: string): Promise<Score[]> {
  const db = createAdminClient();
  let team = db.from("profiles").select("id, full_name, email, role").in("role", ["admin", "counsellor"]);
  if (only) team = team.eq("id", only);
  const [{ data: people }, { data: leads }, { data: pays }] = await Promise.all([
    team,
    db.from("enquiries").select("owner_id, status, student_id, created_at").not("owner_id", "is", null).gte("created_at", from),
    db.from("payments").select("student_id, course_id, amount").eq("status", "paid").gte("paid_at", from),
  ]);
  // won leads only: a payment counts for the owner of the enrolled lead for that course (or a course-less general enquiry)
  const { data: won } = await db.from("enquiries").select("owner_id, student_id, course_id").not("owner_id", "is", null).not("student_id", "is", null).eq("status", "enrolled");
  return (people ?? []).map((p) => {
    const mine = (leads ?? []).filter((l) => l.owner_id === p.id);
    const mineWon = (won ?? []).filter((w) => w.owner_id === p.id);
    const credited = (x: { student_id: string; course_id: string }) => mineWon.some((w) => w.student_id === x.student_id && (!w.course_id || w.course_id === x.course_id));
    return {
      id: p.id, name: p.full_name || p.email || "-", role: p.role, leads: mine.length,
      contacted: mine.filter((l) => l.status !== "new").length, enrolled: mine.filter((l) => l.status === "enrolled").length,
      lost: mine.filter((l) => l.status === "closed").length,
      revenue: (pays ?? []).filter(credited).reduce((a, x) => a + x.amount, 0),
    };
  }).sort((a, b) => b.enrolled - a.enrolled || b.leads - a.leads);
}
