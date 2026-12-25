import Link from "next/link";
import { meFor } from "@/lib/auth";
import { MODES } from "@/lib/hr";
import { MODES as PLACEMENT_MODES } from "@/lib/placements";
import type { Ctx } from "./Ops";
import { has } from "@/lib/roles";

type Ev = { day: string; time: string; title: string; sub?: string; href?: string; kind: keyof typeof KIND };
const KIND = { holiday: ["Holiday", "bg-violet-100 text-violet-800"], leave: ["Leave", "bg-amber-100 text-amber-900"], meeting: ["Meeting", "bg-sky-100 text-sky-800"],
  class: ["Class", "bg-emerald-100 text-emerald-800"], interview: ["Interview", "bg-rose-100 text-rose-800"], task: ["Due", "bg-slate-100 text-slate-700"] } as const;
const ist = (iso: string) => { const d = new Date(Date.parse(iso) + 330 * 60_000).toISOString(); return { day: d.slice(0, 10), time: d.slice(11, 16) }; };
const hm = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const dayName = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

// Everything with a date for this person in one month, day by day: holidays, their leave (and their direct reports'), meetings
// they're in (lead meetings too), tasks due, their classes (trainers), interviews they take (HR hiring) and placement interviews (Placements).
export async function MyCalendar({ c, month }: { c: Ctx; month?: string }) {
  const { me, role, reports, name, here, today, db } = c;
  const [y, mo] = (month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : today.slice(0, 7)).split("-").map(Number);
  const first = ymd(new Date(Date.UTC(y, mo - 1, 1))), last = ymd(new Date(Date.UTC(y, mo, 0))), ym = first.slice(0, 7);
  const shift = (n: number) => ymd(new Date(Date.UTC(y, mo - 1 + n, 1))).slice(0, 7);
  const from = `${first}T00:00:00+05:30`, to = `${last}T23:59:59+05:30`, people = [me, ...reports];
  // Service key, every read limited to this person (or their direct reports' leave), so admins see their own month, not everyone's.
  const [{ data: hols }, { data: leave }, { data: mine }, { data: tasks }, classes, { data: interviews }, placement] = await Promise.all([
    db.from("holidays").select("day, name").gte("day", first).lte("day", last),
    db.from("leave_requests").select("user_id, kind, from_day, to_day, half_day, status").in("user_id", people).in("status", ["approved", "manager", "hr"]).lte("from_day", last).gte("to_day", first),
    db.from("meeting_people").select("meetings!inner(id, title, starts_at, minutes, place, enquiry_id, enquiries(name))").eq("user_id", me).gte("meetings.starts_at", from).lte("meetings.starts_at", to),
    db.from("tasks").select("id, title, due_on").eq("assignee_id", me).neq("status", "done").gte("due_on", first).lte("due_on", last),
    has(c.profile, "trainer") ? db.from("class_sessions").select("id, starts_at, minutes, title, batch_id, batches!inner(name, trainer_id, courses(title))").eq("batches.trainer_id", me).is("cancelled_at", null).gte("starts_at", from).lte("starts_at", to) : Promise.resolve({ data: [] }),
    db.from("interviews").select("id, round, at, mode, candidates(full_name, role)").eq("interviewer_id", me).gte("at", from).lte("at", to),
    has(c.profile, "placement") ? db.from("placement_interviews").select("id, round, at, mode, place, placement_applications!inner(opening_id, profiles!placement_applications_student_id_fkey(full_name), openings(title, companies(name)))").gte("at", from).lte("at", to) : Promise.resolve({ data: [] }),
  ]);
  const ev: Ev[] = [];
  for (const h of hols ?? []) ev.push({ day: h.day, time: "", title: h.name, kind: "holiday" });
  for (const l of leave ?? []) {
    for (let d = l.from_day < first ? first : l.from_day; d <= l.to_day && d <= last; d = ymd(new Date(Date.parse(`${d}T00:00:00Z`) + 864e5))) {
      const who = l.user_id === me ? "You're" : `${name(l.user_id)} is`;
      ev.push({ day: d, time: "", title: `${who} on ${l.kind === "wfh" ? "work from home" : `${l.kind} leave`}${l.half_day ? " (half day)" : ""}`, sub: l.status === "approved" ? undefined : "waiting for approval", kind: "leave", href: l.user_id === me ? meFor(role) : undefined });
    }
  }
  for (const r of mine ?? []) {
    const m = r.meetings, t = ist(m.starts_at), lead = m.enquiry_id ? `/${role === "admin" ? "admin" : "sales"}/enquiries/${m.enquiry_id}` : null;
    ev.push({ day: t.day, time: t.time, title: m.title, sub: [m.enquiries?.name ? `with ${m.enquiries.name}` : "", m.place, `${m.minutes} min`].filter(Boolean).join(" · "), href: lead && role !== "trainer" ? lead : `${here}?tab=meetings`, kind: "meeting" });
  }
  for (const t of tasks ?? []) ev.push({ day: t.due_on!, time: "", title: t.title, href: `${here}#task-${t.id}`, kind: "task" });
  for (const s of classes.data ?? []) { const t = ist(s.starts_at); ev.push({ day: t.day, time: t.time, title: s.title || `${s.batches.courses?.title} class`, sub: `${s.batches.name} · ${s.minutes} min`, href: `/trainer/batches/${s.batch_id}`, kind: "class" }); }
  for (const i of interviews ?? []) { const t = ist(i.at); ev.push({ day: t.day, time: t.time, title: `Interview: ${i.candidates?.full_name ?? "candidate"}`, sub: [i.candidates?.role, `round ${i.round}`, MODES[i.mode as keyof typeof MODES]].filter(Boolean).join(" · "), href: `${meFor(role)}#interviews`, kind: "interview" }); }
  for (const p of placement.data ?? []) {
    const t = ist(p.at), a = p.placement_applications;
    ev.push({ day: t.day, time: t.time, title: `${a.profiles?.full_name ?? "Student"} · ${a.openings?.companies?.name ?? ""}`, sub: [a.openings?.title, `round ${p.round}`, PLACEMENT_MODES[p.mode as keyof typeof PLACEMENT_MODES], p.place].filter(Boolean).join(" · "), href: `/placement-cell/openings/${a.opening_id}`, kind: "interview" });
  }
  const days = [...new Set(ev.map((e) => e.day))].sort();
  const sorted = (d: string) => ev.filter((e) => e.day === d).sort((a, b) => (a.time || "00:00").localeCompare(b.time || "00:00") || a.kind.localeCompare(b.kind));
  const heading = new Date(`${first}T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <section className="card">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="font-bold text-navy">Calendar · {heading}</h2>
        <span className="ml-auto flex gap-2 text-sm"><Link className="btn-ghost !h-8 px-3" href={`${here}?tab=calendar&m=${shift(-1)}`}>← Previous</Link>
          {ym !== today.slice(0, 7) ? <Link className="btn-ghost !h-8 px-3" href={`${here}?tab=calendar`}>This month</Link> : null}
          <Link className="btn-ghost !h-8 px-3" href={`${here}?tab=calendar&m=${shift(1)}`}>Next →</Link></span>
      </div>
      <p className="mb-3 flex flex-wrap gap-1.5 text-xs">{Object.values(KIND).map(([l, cls]) => <span key={l} className={`rounded-full px-2 py-0.5 font-semibold ${cls}`}>{l}</span>)}</p>
      {days.length ? <ol className="divide-y divide-line">{days.map((d) => (
        <li key={d} className={`grid gap-2 py-3 sm:grid-cols-[110px_1fr] ${d === today ? "rounded-lg bg-mist px-2" : ""}`}>
          <p className={`text-sm font-semibold ${d === today ? "text-brand-600" : d < today ? "text-slate-400" : "text-navy"}`}>{d === today ? "Today" : dayName(d)}</p>
          <ul className="space-y-1.5">{sorted(d).map((e, n) => { const [label, cls] = KIND[e.kind]; const body = <>
            <span className={`mr-2 rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{e.time ? hm(e.time) : label}</span><span className="font-semibold text-navy">{e.title}</span>{e.sub ? <span className="muted"> · {e.sub}</span> : null}</>;
            return <li key={n} className="text-sm">{e.href ? <a className="hover:underline" href={e.href}>{body}</a> : body}</li>; })}</ul>
        </li>))}</ol>
        : <p className="muted text-sm">Nothing this month.</p>}
      <p className="muted mt-3 text-xs">Holidays, {reports.length ? "your and your team's leave" : "your leave"}, meetings you&apos;re in, tasks due{has(c.profile, "trainer") ? ", your classes" : ""}, interviews you take{role === "placement" ? ", placement interviews" : ""}.</p>
    </section>
  );
}
