import "server-only";
import { createAdminClient } from "./supabase/admin";
import { todayIST } from "./enquiry-query";
import { OPEN_STAGES } from "./stages";

export type Assignment = { mode: "off" | "balanced" | "by_course"; members: string[]; courses: Record<string, string> };
export const NO_ASSIGN: Assignment = { mode: "off", members: [], courses: {} };

// Who is away today: the "I'm on leave" switch (until: null) or approved leave covering today (until its last day),
// and who works from home today (approved WFH). WFH isn't away.
export async function awayToday() {
  const db = createAdminClient(), today = todayIST();
  const [{ data: flag }, { data: leave }] = await Promise.all([db.from("profiles").select("id").eq("on_leave", true),
    db.from("leave_requests").select("user_id, kind, to_day").eq("status", "approved").lte("from_day", today).gte("to_day", today)]);
  const away = new Map<string, string | null>((flag ?? []).map((p) => [p.id, null]));
  for (const l of leave ?? []) if (l.kind !== "wfh" && !away.has(l.user_id)) away.set(l.user_id, l.to_day);
  return { away, wfh: new Set((leave ?? []).filter((l) => l.kind === "wfh" && !away.has(l.user_id)).map((l) => l.user_id)) };
}

export async function getAssignment(includeAway = false): Promise<Assignment> { // Team page edits the full list
  const db = createAdminClient();
  const [{ data }, { away: off }] = await Promise.all([db.from("admin_settings").select("value").eq("key", "lead_assignment").maybeSingle(), awayToday()]);
  const v = (data?.value ?? {}) as Partial<Assignment>;
  // people on leave (switch or approved leave today) get no new leads
  return { mode: v.mode === "balanced" || v.mode === "by_course" ? v.mode : "off", members: Array.isArray(v.members) ? v.members.filter((m) => includeAway || !off.has(m)) : [], courses: v.courses && typeof v.courses === "object" ? v.courses : {} };
}

// Who gets a new lead: the course's counsellor (by_course), else the team member with the fewest open leads.
export async function pickOwner(courseId?: string | null): Promise<string | null> {
  const a = await getAssignment();
  if (a.mode === "off" || !a.members.length) return null;
  if (a.mode === "by_course" && courseId && a.members.includes(a.courses[courseId])) return a.courses[courseId];
  const db = createAdminClient();
  const { data: open } = await db.from("enquiries").select("owner_id").in("owner_id", a.members).in("status", OPEN_STAGES);
  const load = (id: string) => (open ?? []).filter((o) => o.owner_id === id).length;
  return [...a.members].sort((x, y) => load(x) - load(y))[0] ?? null;
}

// Many leads at once (CSV import): same rules, counting as we go so the load stays balanced.
export async function ownerPicker() {
  const a = await getAssignment();
  if (a.mode === "off" || !a.members.length) return () => null;
  const { data: open } = await createAdminClient().from("enquiries").select("owner_id").in("owner_id", a.members).in("status", OPEN_STAGES);
  const load = new Map(a.members.map((m) => [m, (open ?? []).filter((o) => o.owner_id === m).length]));
  return (courseId?: string | null): string | null => {
    const fixed = a.mode === "by_course" && courseId && a.members.includes(a.courses[courseId]) ? a.courses[courseId] : null;
    const who = fixed ?? [...load.entries()].sort((x, y) => x[1] - y[1])[0][0];
    load.set(who, (load.get(who) ?? 0) + 1);
    return who;
  };
}
