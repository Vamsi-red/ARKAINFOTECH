import "server-only";
import { createAdminClient } from "./supabase/admin";
import { allRows } from "./accounts";
import { classMark, classPay, HELD, type ClassMark } from "./classes";

export type TrainerClass = { id: string; batch: string; course: string; starts_at: string; minutes: number; mark: ClassMark; late: number; reason: string | null; rate: number | null };
export type TrainerRow = {
  id: string; name: string; email: string | null; classes: number; held: number; onTime: number; late: number; missed: number; cancelled: number;
  minutes: number; pay: number; unrated: number; rating: number | null; ratings: number; list: TrainerClass[];
};

// Every class in [from, to) by trainer: what they did (started on time / late, held, missed, cancelled), minutes taught and pay at
// each batch's hourly rate. Read with the service key: callers check the person may see it (admin, Accounts, or the trainer).
export async function trainerReport(from: string, to: string, only?: string): Promise<TrainerRow[]> {
  const db = createAdminClient(), now = new Date().toISOString();
  let q = db.from("class_sessions").select("id, batch_id, starts_at, minutes, started_at, cancelled_at, cancel_reason, batches!inner(name, trainer_id, courses(title))")
    .gte("starts_at", from).lt("starts_at", to).not("batches.trainer_id", "is", null).order("starts_at");
  if (only) q = q.eq("batches.trainer_id", only);
  const sessions = await allRows((a, b) => q.range(a, b));
  const ids = sessions.map((s) => s.id), batchIds = [...new Set(sessions.map((s) => s.batch_id))];
  const trainerIds = [...new Set(sessions.map((s) => s.batches.trainer_id!))];
  const [taken, { data: rates }, { data: people }, stars] = await Promise.all([
    ids.length ? allRows((a, b) => db.from("attendance").select("session_id").in("session_id", ids).order("session_id").range(a, b)) : Promise.resolve([]),
    batchIds.length ? db.from("trainer_rates").select("batch_id, rate").in("batch_id", batchIds) : Promise.resolve({ data: [] }),
    trainerIds.length ? db.from("profiles").select("id, full_name, email").in("id", trainerIds) : Promise.resolve({ data: [] }),
    ids.length ? allRows((a, b) => db.from("class_feedback").select("session_id, rating").in("session_id", ids).order("session_id").range(a, b)) : Promise.resolve([]),
  ]);
  const marked = new Set(taken.map((t) => t.session_id));
  return trainerIds.map((tid) => {
    const p = (people ?? []).find((x) => x.id === tid);
    const list: TrainerClass[] = sessions.filter((s) => s.batches.trainer_id === tid).map((s) => {
      const { mark, late } = classMark(s, marked.has(s.id), now);
      return { id: s.id, batch: s.batches.name, course: s.batches.courses?.title ?? "", starts_at: s.starts_at, minutes: s.minutes, mark, late, reason: s.cancel_reason,
        rate: (rates ?? []).find((r) => r.batch_id === s.batch_id)?.rate ?? null };
    });
    const held = list.filter((c) => HELD.includes(c.mark)), mine = new Set(list.map((c) => c.id));
    const given = stars.filter((f) => mine.has(f.session_id)); // students' 1 to 5 ratings of these classes
    return {
      id: tid, name: p?.full_name || p?.email || "Trainer", email: p?.email ?? null,
      classes: list.filter((c) => c.mark !== "upcoming" && c.mark !== "cancelled").length, held: held.length,
      onTime: list.filter((c) => c.mark === "on_time").length, late: list.filter((c) => c.mark === "late").length,
      missed: list.filter((c) => c.mark === "missed").length, cancelled: list.filter((c) => c.mark === "cancelled").length,
      minutes: held.reduce((a, c) => a + c.minutes, 0), pay: held.reduce((a, c) => a + (c.rate ? classPay(c.minutes, c.rate) : 0), 0),
      unrated: held.filter((c) => !c.rate).length, list, ratings: given.length,
      rating: given.length ? Math.round((given.reduce((a, f) => a + f.rating, 0) / given.length) * 10) / 10 : null,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
export const hours = (minutes: number) => `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ""}`;
