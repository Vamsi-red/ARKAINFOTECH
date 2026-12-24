import "server-only";
import { createAdminClient } from "./supabase/admin";
import { getAssignment } from "./assign";
import { OPEN_STAGES } from "./stages";
import { allRows } from "./accounts";
import { monthOf, monthRange, type Period } from "./periods";
export { isMonth, monthOf, monthRange, periodOf, periodOptions, quarterOf, type Period } from "./periods";

/* Sales team = counsellor accounts (shown as "Sales"). Everything here uses the service client,
   so callers must already have checked who may see whose numbers. Money is in paise, before GST. */

export type SalesRules = {
  base_pct: number;        // % of collections up to the monthly target (or of everything when no target)
  bonus_pct: number;       // % of collections above the target
  per_enrol: number;       // ₹ per enrolment after `per_enrol_after`
  per_enrol_after: number;
  sla_hours: number;       // new lead not contacted within this → reassigned (0 = off)
  discount_pct: number;    // enrol link more than this % below the course fee needs approval (0 = never)
};
export const DEFAULT_RULES: SalesRules = { base_pct: 3, bonus_pct: 5, per_enrol: 0, per_enrol_after: 0, sla_hours: 0, discount_pct: 20 };

export async function getRules(): Promise<SalesRules> {
  const { data } = await createAdminClient().from("admin_settings").select("value").eq("key", "sales_rules").maybeSingle();
  const v = (data?.value ?? {}) as Partial<SalesRules>;
  const n = (x: unknown, d: number) => (typeof x === "number" && isFinite(x) && x >= 0 ? x : d);
  return Object.fromEntries(Object.entries(DEFAULT_RULES).map(([k, d]) => [k, n(v[k as keyof SalesRules], d)])) as SalesRules;
}

export function daysLeft(month: string) {
  const end = Date.parse(monthRange(month).to), now = Date.now();
  return Math.max(0, Math.ceil((end - now) / 864e5));
}

export function incentive(collected: number, enrols: number, target: number, r: SalesRules) {
  const upTo = target ? Math.min(collected, target) : collected, above = target ? Math.max(0, collected - target) : 0;
  return Math.round((upTo * r.base_pct) / 100 + (above * r.bonus_pct) / 100 + Math.max(0, enrols - r.per_enrol_after) * r.per_enrol * 100);
}

// Who a payment counts towards: the owner of the enrol-link's lead, else of the student's latest owned lead
// (matched by account, then phone/email, which also links that lead to the student).
export async function creditFor(studentId: string, linkCode?: string | null): Promise<string | null> {
  const db = createAdminClient();
  if (linkCode) {
    const { data: l } = await db.from("registration_links").select("enquiry_id").eq("code", linkCode).maybeSingle();
    if (l?.enquiry_id) {
      // link the lead to the student's account too, so "won" and collections follow it
      await db.from("enquiries").update({ student_id: studentId }).eq("id", l.enquiry_id).is("student_id", null);
      const { data: e } = await db.from("enquiries").select("owner_id").eq("id", l.enquiry_id).maybeSingle();
      if (e?.owner_id) return e.owner_id;
    }
  }
  const { data: own } = await db.from("enquiries").select("owner_id").eq("student_id", studentId).not("owner_id", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (own?.owner_id) return own.owner_id;
  const { data: p } = await db.from("profiles").select("email, phone").eq("id", studentId).maybeSingle();
  const who = [p?.email ? `email.ilike.${p.email.replace(/[,()*%\\_]/g, "")}` : "", p?.phone ? `phone.eq.${p.phone.replace(/[,()*%\\]/g, "")}` : ""].filter(Boolean).join(",");
  if (!who) return null;
  const { data: m } = await db.from("enquiries").select("id, owner_id").or(who).not("owner_id", "is", null).is("student_id", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!m?.owner_id) return null;
  await db.from("enquiries").update({ student_id: studentId }).eq("id", m.id);
  return m.owner_id;
}

// Sales hierarchy, lowest first. Each person reports to someone of a higher level; a Sales Manager reports to Admin.
export const LEVELS = { bda: "BDA", tl: "Team Leader", stl: "Senior Team Leader", sm: "Sales Manager" } as const;
export type Level = keyof typeof LEVELS;
export const LEVEL_ORDER = Object.keys(LEVELS) as Level[];
export const levelOf = (l?: string | null): Level => (l && l in LEVELS ? (l as Level) : "bda");
export const rank = (l?: string | null) => LEVEL_ORDER.indexOf(levelOf(l));

export type Member = { id: string; name: string; email: string; phone: string; since: string; lead: boolean; level: Level; reportsTo: string | null; onLeave: boolean };
export async function salesTeam(): Promise<Member[]> {
  const { data } = await createAdminClient().from("profiles").select("id, full_name, email, phone, created_at, sales_level, reports_to, on_leave").eq("role", "counsellor").eq("is_demo", false).order("full_name");
  return (data ?? []).map((p) => ({ id: p.id, name: p.full_name || p.email || "-", email: p.email ?? "", phone: p.phone ?? "", since: p.created_at, lead: levelOf(p.sales_level) !== "bda", level: levelOf(p.sales_level), reportsTo: p.reports_to, onLeave: p.on_leave }));
}

// Everyone below `id` in the reporting lines (not including `id`); `seen` stops on a loop.
export function below(team: Pick<Member, "id" | "reportsTo">[], id: string, seen = new Set<string>([id])): string[] {
  return team.filter((m) => m.reportsTo === id && !seen.has(m.id)).flatMap((m) => (seen.add(m.id), [m.id, ...below(team, m.id, seen)]));
}

export type MonthRow = Member & {
  collected: number; enrols: number; targetRevenue: number; targetEnrols: number; incentive: number; paidOut: number | null;
  calls: number; leads: number; contacted: number; won: number; firstContactMins: number | null;
};

// One row per salesperson for one or more months: collections, enrolments, target, incentive, calls, lead funnel.
// Targets add up over the months; the incentive is worked out month by month (each month has its own target) and added up.
export async function periodStats(months: string[], only?: string): Promise<MonthRow[]> {
  const db = createAdminClient();
  const from = monthRange(months[0]).from, to = monthRange(months[months.length - 1]).to;
  const own = (col: string) => (only ? { [col]: only } : {});
  const [team0, rules, pays, { data: targets }, { data: payouts }, leads] = await Promise.all([
    salesTeam(), getRules(),
    allRows((a, b) => db.from("payments").select("id, credited_to, amount, gst_amount, paid_at").eq("status", "paid").not("credited_to", "is", null).match(own("credited_to")).gte("paid_at", from).lt("paid_at", to).order("id").range(a, b)),
    db.from("sales_targets").select("*").in("month", months).match(own("user_id")),
    db.from("incentive_payouts").select("user_id, amount").in("month", months).match(own("user_id")),
    allRows((a, b) => db.from("enquiries").select("owner_id, status, created_at, first_contact_at").not("owner_id", "is", null).match(own("owner_id")).gte("created_at", from).lt("created_at", to).order("id").range(a, b)),
  ]);
  const team = team0.filter((m) => !only || m.id === only), ids = pays.map((p) => p.id), perPay = new Map<string, number>();
  const [enrols, calls] = await Promise.all([
    Promise.all(Array.from({ length: Math.ceil(ids.length / 150) }, (_, i) => db.from("enrolments").select("payment_id").in("payment_id", ids.slice(i * 150, i * 150 + 150)))),
    // counted per person: a year of calls is far too many rows to fetch
    Promise.all(team.map((m) => db.from("call_logs").select("id", { count: "exact", head: true }).eq("user_id", m.id).gte("created_at", from).lt("created_at", to))),
  ]);
  for (const e of enrols.flatMap((r) => r.data ?? [])) if (e.payment_id) perPay.set(e.payment_id, (perPay.get(e.payment_id) ?? 0) + 1);
  return team.map((m, i) => {
    const mp = pays.filter((p) => p.credited_to === m.id);
    const per = months.map((mo) => {
      const ps = mp.filter((p) => monthOf(new Date(p.paid_at!)) === mo), t = targets?.find((x) => x.user_id === m.id && x.month === mo);
      return { c: ps.reduce((a, p) => a + p.amount - p.gst_amount, 0), n: ps.reduce((a, p) => a + (perPay.get(p.id) ?? 0), 0), t: t?.revenue ?? 0, te: t?.enrolments ?? 0 };
    });
    const add = (k: "c" | "n" | "t" | "te") => per.reduce((a, x) => a + x[k], 0), paid = (payouts ?? []).filter((p) => p.user_id === m.id);
    const ml = leads.filter((l) => l.owner_id === m.id);
    const fc = ml.filter((l) => l.first_contact_at).map((l) => (Date.parse(l.first_contact_at!) - Date.parse(l.created_at)) / 6e4).filter((x) => x >= 0);
    return {
      ...m, collected: add("c"), enrols: add("n"), targetRevenue: add("t"), targetEnrols: add("te"),
      incentive: per.reduce((a, x) => a + incentive(x.c, x.n, x.t, rules), 0), paidOut: paid.length ? paid.reduce((a, p) => a + p.amount, 0) : null,
      calls: calls[i].count ?? 0, leads: ml.length,
      contacted: ml.filter((l) => l.status !== "new").length, won: ml.filter((l) => l.status === "enrolled").length,
      firstContactMins: fc.length ? Math.round(fc.reduce((a, x) => a + x, 0) / fc.length) : null,
    };
  }).sort((a, b) => b.collected - a.collected || b.enrols - a.enrols);
}
export const monthStats = (month: string, only?: string) => periodStats([month], only);

// What a period may still bring in, per salesperson: unpaid dues falling due in it (from students whose lead they own)
// and their open pipeline (expected fee × chance at its stage). Before GST, in paise.
export async function forecastFor(p: Period, only?: string) {
  const db = createAdminClient();
  const own = only ? { owner_id: only } : {};
  const [open, dues] = await Promise.all([
    allRows((a, b) => db.from("enquiries").select("owner_id, status, hot, expected_amount, courses(fee)").not("owner_id", "is", null).match(own).in("status", OPEN_STAGES).order("id").range(a, b)),
    allRows((a, b) => db.from("instalments").select("student_id, amount").is("payment_id", null).gte("due_on", p.months[0]).lt("due_on", p.to.slice(0, 10)).order("id").range(a, b)),
  ]);
  const sids = [...new Set(dues.map((d) => d.student_id))], ownerOf = new Map<string, string>();
  const links = await Promise.all(Array.from({ length: Math.ceil(sids.length / 150) }, (_, i) =>
    db.from("enquiries").select("student_id, owner_id").in("student_id", sids.slice(i * 150, i * 150 + 150)).not("owner_id", "is", null).order("created_at")));
  for (const l of links.flatMap((r) => r.data ?? [])) if (l.student_id && l.owner_id) ownerOf.set(l.student_id, l.owner_id); // latest lead wins
  const out = new Map<string, { dues: number; pipeline: number }>(), at = (id: string) => out.get(id) ?? out.set(id, { dues: 0, pipeline: 0 }).get(id)!;
  for (const l of open) at(l.owner_id!).pipeline += pipelineValue([{ status: l.status, hot: l.hot, fee: l.expected_amount !== null ? l.expected_amount / 100 : l.courses?.fee ?? 0 }]);
  for (const d of dues) { const o = ownerOf.get(d.student_id); if (o && (!only || o === only)) at(o).dues += d.amount; }
  return out;
}

// Hot / Warm / Cold from what we already know about the lead.
type ScoreIn = { status: string; source: string; hot: boolean; created_at: string; college?: string | null; email?: string | null; next_follow_up?: string | null };
export function leadScore(e: ScoreIn): { label: "Hot" | "Warm" | "Cold"; points: number } {
  if (e.status === "enrolled" || e.status === "closed") return { label: "Cold", points: 0 };
  const days = (Date.now() - Date.parse(e.created_at)) / 864e5;
  let p = 0;
  if (e.hot) p += 40;
  p += ({ checkout: 30, register: 30, syllabus: 15, walk_in: 25, referral: 20, college_visit: 10, offer: 10, waitlist: 15 } as Record<string, number>)[e.source] ?? 5;
  p += ({ contacted: 10, interested: 25, counselling: 30, follow_up: 25, payment_pending: 35 } as Record<string, number>)[e.status] ?? 0;
  p += days <= 3 ? 15 : days <= 14 ? 5 : days > 45 ? -15 : 0;
  if (e.college) p += 5;
  if (e.email) p += 5;
  return { label: p >= 60 ? "Hot" : p >= 30 ? "Warm" : "Cold", points: p };
}
export const SCORE_TONE = { Hot: "bg-orange-50 text-orange-700", Warm: "bg-amber-50 text-amber-800", Cold: "bg-slate-100 text-slate-500" } as const;

// Expected revenue from open leads: expected fee (or the course fee) × chance of closing at this stage.
const STAGE_CHANCE: Record<string, number> = { new: 0.1, contacted: 0.25, interested: 0.5, counselling: 0.6, follow_up: 0.5, payment_pending: 0.75 };
export const pipelineValue = (leads: { status: string; hot: boolean; fee: number }[]) =>
  leads.reduce((a, l) => a + Math.round(l.fee * 100 * Math.min(0.8, (STAGE_CHANCE[l.status] ?? 0) + (l.hot ? 0.2 : 0))), 0);

export const SOURCES: Record<string, string> = { walk_in: "Walk-in", phone: "Phone call", college_visit: "College visit", referral: "Referral", other: "Other" };
export const CALL_OUTCOMES: Record<string, string> = { connected: "Connected", no_answer: "No answer", busy: "Busy", callback: "Call back later", wrong_number: "Wrong number" };

// Auto-reassign: a new lead nobody contacted within `sla_hours` (and untouched since) goes to the least-busy
// other salesperson who's in the auto-assign list and not on leave. Runs from the daily job and, at most every
// 15 minutes, when the team opens their dashboard or leads (Vercel Hobby only allows daily cron jobs).
export async function sweepStaleLeads(force = false) {
  const db = createAdminClient();
  const rules = await getRules();
  if (!rules.sla_hours) return 0;
  if (!force) {
    const { data: last } = await db.from("admin_settings").select("value").eq("key", "sla_last_run").maybeSingle();
    if (Date.now() - Number((last?.value as { at?: number } | null)?.at ?? 0) < 15 * 6e4) return 0;
    await db.from("admin_settings").upsert({ key: "sla_last_run", value: { at: Date.now() } }, { onConflict: "key" });
  }
  const a = await getAssignment();
  if (a.members.length < 2) return 0;
  const cutoff = new Date(Date.now() - rules.sla_hours * 3600e3).toISOString();
  const { data: stale } = await db.from("enquiries").select("id, owner_id, notes").eq("status", "new").is("first_contact_at", null)
    .in("owner_id", a.members).lt("created_at", cutoff).lt("updated_at", cutoff).limit(100);
  if (!stale?.length) return 0;
  const { data: called } = await db.from("call_logs").select("enquiry_id").in("enquiry_id", stale.map((s) => s.id));
  const { data: open } = await db.from("enquiries").select("owner_id").in("owner_id", a.members).in("status", OPEN_STAGES);
  const load = new Map(a.members.map((m) => [m, (open ?? []).filter((o) => o.owner_id === m).length]));
  const when = new Date().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  let moved = 0;
  for (const l of stale.filter((s) => !(called ?? []).some((c) => c.enquiry_id === s.id))) {
    const to = [...load.entries()].filter(([m]) => m !== l.owner_id).sort((x, y) => x[1] - y[1])[0]?.[0];
    if (!to) continue;
    await db.from("enquiries").update({ owner_id: to, notes: [`[${when} · System] Auto-reassigned: not contacted within ${rules.sla_hours}h`, l.notes].filter(Boolean).join("\n").slice(0, 20000) }).eq("id", l.id);
    load.set(to, (load.get(to) ?? 0) + 1);
    moved++;
  }
  return moved;
}
