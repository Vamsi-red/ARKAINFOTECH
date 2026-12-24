import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { toCsv, todayIST } from "@/lib/enquiry-query";
import { studentPool } from "@/lib/placement-pool";
import { APP_STATUS, STANDING, type AppStatus } from "@/lib/placements";

// Placements team and admins: every student who could be placed, with their applications and offers. Rupees.
export async function GET() {
  const { profile } = await getSession();
  if (profile?.role !== "admin" && profile?.role !== "placement") return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const db = createAdminClient();
  const [pool, { data: courses }, { data: openings }] = await Promise.all([studentPool(), db.from("courses").select("id, title"), db.from("openings").select("id, title, companies(name)")]);
  const course = (id: string) => courses?.find((c) => c.id === id)?.title ?? "";
  const job = (id: string) => { const o = openings?.find((x) => x.id === id); return o ? `${o.title} at ${o.companies?.name}` : ""; };
  const csv = toCsv([["Name", "Email", "Phone", "Courses", "Completed", "Qualification", "College", "Year of passing", "Skills", "Standing", "Applications", "Applied to", "Best package (₹ a year)", "Placed at", "Joining date"],
    ...pool.map((s) => { const best = Math.max(0, ...s.apps.map((a) => a.offer_ctc ?? 0)), placed = s.apps.find((a) => a.status === "placed");
      return [s.full_name ?? "", s.email ?? "", s.phone ?? "", s.courses.map(course).join("; "), s.done.map(course).join("; "), [s.qualification, s.specialization].filter(Boolean).join(", "), s.college ?? "", s.graduation_year ?? "",
        s.skills ?? "", STANDING[s.standing][0], s.apps.length, s.apps.map((a) => `${job(a.opening_id)} (${APP_STATUS[a.status as AppStatus][0]})`).join("; "), best ? best / 100 : "", placed ? job(placed.opening_id) : "", placed?.joining_date ?? ""]; })]);
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="placements-${todayIST()}.csv"` } });
}
