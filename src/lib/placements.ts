// Placements: labels and the rules for where a student stands. Pure (checked by npm run check:templates).

// [label, Status tone]
export const APP_STATUS = {
  applied: ["Applied", "new"], shortlisted: ["Shortlisted", "contacted"], interview: ["Interviewing", "interested"], offered: ["Offered", "follow_up"],
  placed: ["Placed", "active"], rejected: ["Not selected", "closed"], withdrawn: ["Withdrawn", "closed"],
} as const;
export type AppStatus = keyof typeof APP_STATUS;
export const OPEN_APP: readonly AppStatus[] = ["applied", "shortlisted", "interview", "offered"];
export const MODES = { online: "Online", in_person: "In person", phone: "Phone" } as const;
export const RESULTS = { pending: ["Waiting", "new"], passed: ["Cleared", "active"], failed: ["Not cleared", "failed"], no_show: ["Didn't attend", "closed"] } as const;

// Where a student stands, most advanced first. override: what the Placements team or the student set (null = automatic:
// eligible once they've completed a course). A placed student stays placed even if they opt out later.
export const STANDING = {
  placed: ["Placed", "active"], offered: ["Has an offer", "follow_up"], interviewing: ["Interviewing", "interested"], applied: ["Applied", "contacted"],
  eligible: ["Eligible", "new"], not_yet: ["Course not completed", "draft"], not_eligible: ["Not eligible", "closed"], opted_out: ["Opted out", "closed"],
} as const;
export type Standing = keyof typeof STANDING;
export function standing(override: string | null | undefined, completed: boolean, apps: { status: string }[]): Standing {
  const has = (s: string) => apps.some((a) => a.status === s);
  if (has("placed")) return "placed";
  if (override === "opted_out") return "opted_out";
  if (override === "not_eligible") return "not_eligible";
  if (override !== "eligible" && !completed) return "not_yet";
  return has("offered") ? "offered" : has("interview") ? "interviewing" : has("applied") || has("shortlisted") ? "applied" : "eligible";
}
// Eligible students who aren't placed yet can apply to openings.
export const canApply = (s: Standing) => s === "eligible" || s === "applied" || s === "interviewing" || s === "offered";
// An opening is for any course (empty list) or for students of one of its courses.
export const forCourses = (opening: string[], mine: string[]) => !opening.length || opening.some((c) => mine.includes(c));

// Yearly package in paise → "₹4.5 LPA"
export const lpa = (p: number | null | undefined) => (p ? `₹${(p / 1e7).toFixed(2).replace(/\.?0+$/, "")} LPA` : "-");
export const median = (xs: number[]) => { const v = [...xs].sort((a, b) => a - b), m = v.length >> 1; return v.length ? (v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2)) : 0; };

// Career prep (Placements → Career prep, the student's Career page).
export const PREP_KINDS = { resume: "Resume tips", interview: "Interview prep", challenge: "Coding challenge" } as const;
export const MOCK_STATUS: Record<string, [string, string]> = { requested: ["Requested", "bg-amber-50 text-amber-800"], scheduled: ["Scheduled", "bg-sky-50 text-navy"], done: ["Done", "bg-emerald-50 text-emerald-700"], cancelled: ["Cancelled", "bg-mist text-slate-600"] };
