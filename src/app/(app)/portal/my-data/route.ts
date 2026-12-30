import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIST } from "@/lib/enquiry-query";

// "Download my data": everything Arka holds about the signed-in person, as one JSON file (their right to a copy).
// Each part is the rows of one table that are theirs; files they uploaded stay downloadable from the portal.
const PARTS: [label: string, table: string, column: string][] = [
  ["enrolments", "enrolments", "student_id"], ["payments", "payments", "student_id"], ["instalments", "instalments", "student_id"],
  ["batch_change_requests", "batch_requests", "student_id"], ["class_attendance", "attendance", "student_id"], ["class_ratings", "class_feedback", "student_id"],
  ["classes_missed_notes", "class_absences", "student_id"], ["class_chat_messages", "class_messages", "author_id"], ["lesson_progress", "lesson_progress", "student_id"],
  ["lessons_watched", "lessons_watched", "student_id"], ["lesson_notes", "lesson_notes", "student_id"], ["learning_days", "learning_days", "student_id"],
  ["assignment_submissions", "submissions", "student_id"], ["test_attempts", "assessment_attempts", "student_id"], ["test_results", "assessment_results", "student_id"],
  ["flashcard_reviews", "flashcard_reviews", "student_id"], ["coding_challenges", "challenge_solves", "student_id"], ["skill_checks", "skill_checks", "student_id"],
  ["questions_and_support", "tickets", "student_id"], ["community_posts", "discussion_posts", "author_id"], ["community_replies", "discussion_replies", "author_id"],
  ["documents", "student_documents", "student_id"], ["placement_profile", "placement_students", "student_id"], ["job_applications", "placement_applications", "student_id"],
  ["mock_interviews", "mock_interviews", "student_id"], ["referrals", "referrals", "referrer_id"], ["notifications", "notifications", "user_id"],
  ["portfolio", "portfolios", "student_id"], ["resume", "resumes", "student_id"], ["ai_answers_log", "ai_calls", "user_id"], ["coding_practice", "practice_solves", "student_id"],
];

export async function GET(req: NextRequest) {
  const { user, profile } = await getSession();
  if (!user || !profile) return NextResponse.redirect(new URL("/login?next=/portal/profile", req.nextUrl.origin));
  const db = createAdminClient() as unknown as SupabaseClient; // table names vary: every query is filtered to this person
  const got = await Promise.all(PARTS.map(([, t, c]) => db.from(t).select("*").eq(c, profile.id).limit(10000)));
  const clean = (v: string | null) => (v ?? "").replace(/[,()*%\\]/g, "");
  const { data: leads } = await db.from("enquiries").select("*").or([`student_id.eq.${profile.id}`, profile.email ? `email.ilike.${clean(profile.email)}` : ""].filter(Boolean).join(","));
  const tickets = (got[PARTS.findIndex(([l]) => l === "questions_and_support")].data ?? []).map((t) => t.id);
  const { data: replies } = tickets.length ? await db.from("ticket_messages").select("*").in("ticket_id", tickets) : { data: [] };
  const out: Record<string, unknown> = { exported_at: new Date().toISOString(), account: { email: user.email, signed_up: user.created_at, last_sign_in: user.last_sign_in_at }, profile };
  PARTS.forEach(([label], i) => (out[label] = got[i].data ?? []));
  out.support_replies = replies ?? [];
  out.enquiries = leads ?? [];
  return new NextResponse(JSON.stringify(out, null, 2), { headers: {
    "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="arka-my-data-${todayIST()}.json"`, "cache-control": "no-store" } });
}
