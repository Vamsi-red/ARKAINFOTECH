import "server-only";
import { createAdminClient } from "./supabase/admin";
import { resumeFor, resumeText } from "./resume";
import { scoreResume } from "./ats";
import { SOLVES_FOR_JOB_READY } from "./practice";

type Person = { id: string; phone: string | null; linkedin_url: string | null; qualification: string | null; college: string | null; graduation_year: number | null };

// The dashboard's job-ready score: eleven steps a fresher needs before applying, each with where to do it.
// Read with the service key (the AI log is server-only); every query is this one student's rows.
export async function jobReady(me: Person) {
  const db = createAdminClient();
  const [docs, { data: pf }, { count: mocks }, { count: aiTurns }, { count: certs }, cv, { count: solved }] = await Promise.all([
    db.from("student_documents").select("kind").eq("student_id", me.id).in("kind", ["photo", "resume"]).then((r) => new Set((r.data ?? []).map((d) => d.kind))),
    db.from("portfolios").select("is_public").eq("student_id", me.id).maybeSingle(),
    db.from("mock_interviews").select("id", { count: "exact", head: true }).eq("student_id", me.id).eq("status", "done"),
    db.from("ai_calls").select("id", { count: "exact", head: true }).eq("user_id", me.id).eq("kind", "interview"),
    db.from("enrolments").select("id", { count: "exact", head: true }).eq("student_id", me.id).not("certificate_code", "is", null),
    resumeFor(me.id),
    db.from("practice_solves").select("problem_id", { count: "exact", head: true }).eq("student_id", me.id).not("solved_at", "is", null),
  ]);
  const ats = cv.saved ? scoreResume(resumeText(cv)).score : null;
  const steps = [
    { label: "Passport photo", done: docs.has("photo"), href: "/portal/profile#documents", hint: "Under Documents on your profile" },
    { label: "Phone number", done: !!me.phone, href: "/portal/profile", hint: "So recruiters can call you" },
    { label: "Education details", done: !!(me.qualification && me.college && me.graduation_year), href: "/portal/profile", hint: "Degree, college and year" },
    { label: "LinkedIn link", done: !!me.linkedin_url, href: "/portal/profile", hint: "On your profile" },
    { label: "Resume built", done: cv.saved && !!cv.resume.skills && cv.resume.projects.length + cv.resume.experience.length > 0, href: "/portal/resume", hint: "Skills and at least one project" },
    { label: "Resume scores 70+", done: (ats ?? 0) >= 70, href: cv.saved ? "/portal/ats-checker?from=resume" : "/portal/resume", hint: ats === null ? "Build your resume first" : `Yours scores ${ats}` },
    { label: "Resume uploaded", done: docs.has("resume"), href: "/portal/profile#documents", hint: "Save it as PDF and upload it for applications" },
    { label: "Public portfolio", done: !!pf?.is_public, href: "/portal/portfolio", hint: "A link to share with recruiters" },
    // ponytail: about 4 AI interview answers count as one practice round; the AI chat itself is kept only in the browser
    { label: "Mock interview", done: (mocks ?? 0) > 0 || (aiTurns ?? 0) >= 4, href: "/portal/mock-interview", hint: "With the AI or our team" },
    { label: "Coding practice", done: (solved ?? 0) >= SOLVES_FOR_JOB_READY, href: "/portal/practice", hint: `Solve ${SOLVES_FOR_JOB_READY} problems (${Math.min(solved ?? 0, SOLVES_FOR_JOB_READY)} so far)` },
    { label: "Course certificate", done: (certs ?? 0) > 0, href: "/portal/courses", hint: "Finish a course" },
  ];
  return { score: Math.round((steps.filter((s) => s.done).length / steps.length) * 100), steps };
}
