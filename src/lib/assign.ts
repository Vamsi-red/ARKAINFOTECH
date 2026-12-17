import "server-only";
import { createAdminClient } from "./supabase/admin";

export type Assignment = { mode: "off" | "balanced" | "by_course"; members: string[]; courses: Record<string, string> };
export const NO_ASSIGN: Assignment = { mode: "off", members: [], courses: {} };

export async function getAssignment(includeAway = false): Promise<Assignment> { // Team page edits the full list
  const db = createAdminClient();
  const [{ data }, { data: away }] = await Promise.all([db.from("admin_settings").select("value").eq("key", "lead_assignment").maybeSingle(), db.from("profiles").select("id").eq("on_leave", true)]);
  const v = (data?.value ?? {}) as Partial<Assignment>;
  const off = new Set((away ?? []).map((p) => p.id)); // people on leave get no new leads
  return { mode: v.mode === "balanced" || v.mode === "by_course" ? v.mode : "off", members: Array.isArray(v.members) ? v.members.filter((m) => includeAway || !off.has(m)) : [], courses: v.courses && typeof v.courses === "object" ? v.courses : {} };
}

// Who gets a new lead: the course's counsellor (by_course), else the team member with the fewest open leads.
export async function pickOwner(courseId?: string | null): Promise<string | null> {
  const a = await getAssignment();
  if (a.mode === "off" || !a.members.length) return null;
  if (a.mode === "by_course" && courseId && a.members.includes(a.courses[courseId])) return a.courses[courseId];
  const db = createAdminClient();
  const { data: open } = await db.from("enquiries").select("owner_id").in("owner_id", a.members).in("status", ["new", "contacted", "interested"]);
  const load = (id: string) => (open ?? []).filter((o) => o.owner_id === id).length;
  return [...a.members].sort((x, y) => load(x) - load(y))[0] ?? null;
}

// Many leads at once (CSV import): same rules, counting as we go so the load stays balanced.
export async function ownerPicker() {
  const a = await getAssignment();
  if (a.mode === "off" || !a.members.length) return () => null;
  const { data: open } = await createAdminClient().from("enquiries").select("owner_id").in("owner_id", a.members).in("status", ["new", "contacted", "interested"]);
  const load = new Map(a.members.map((m) => [m, (open ?? []).filter((o) => o.owner_id === m).length]));
  return (courseId?: string | null): string | null => {
    const fixed = a.mode === "by_course" && courseId && a.members.includes(a.courses[courseId]) ? a.courses[courseId] : null;
    const who = fixed ?? [...load.entries()].sort((x, y) => x[1] - y[1])[0][0];
    load.set(who, (load.get(who) ?? 0) + 1);
    return who;
  };
}
