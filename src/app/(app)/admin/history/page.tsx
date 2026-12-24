import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { STAFF_ROLES } from "@/lib/hr";
import { PageTitle, day, paise, when } from "@/components/app/ui";

export const metadata: Metadata = { title: "Change history" };
const NAMES: Record<string, string> = {
  enquiries: "Lead", profiles: "Account", enrolments: "Enrolment", payments: "Payment", instalments: "Instalment", refunds: "Refund", expenses: "Expense",
  courses: "Course", tracks: "Track", batches: "Batch", class_sessions: "Class", assignments: "Assignment", submissions: "Submission", assessments: "Test",
  assessment_results: "Test result", course_resources: "Course material", tasks: "Task", meetings: "Meeting", projects: "Project", leave_requests: "Leave request",
  tickets: "Support request", student_documents: "Student document", announcements: "Announcement", departments: "Department", coupons: "Coupon",
  referrals: "Referral", broadcasts: "Broadcast", message_templates: "Template", posts: "Blog post", trainers: "Trainer", testimonials: "Review",
  placements: "Placement", site_content: "Website content", vacancies: "Vacant position", staff_documents: "Staff document", hr_requests: "Request to HR", candidates: "Candidate", interviews: "Interview", reviews: "Performance review", improvement_plans: "Improvement plan", recognitions: "Recognition", salary_structures: "Salary", payroll_runs: "Payroll", resignations: "Resignation", companies: "Company", openings: "Placement opening", placement_applications: "Placement application", placement_interviews: "Placement interview",
};
const PLURAL: Record<string, string> = { Batch: "Batches", Class: "Classes", "Website content": "Website content" };
const LINK: Record<string, (id: string) => string> = {
  courses: (id) => `/admin/courses/${id}`, posts: (id) => `/admin/blog/${id}`, enquiries: (id) => `/admin/enquiries/${id}`,
  profiles: (id) => `/admin/students/${id}`, batches: (id) => `/admin/batches/${id}`, site_content: (k) => `/admin/content#${k}`,
  tasks: (id) => `/admin/work#task-${id}`, tickets: (id) => `/admin/support/${id}`,
};
const VERB = { insert: "added", update: "changed", delete: "deleted" } as const;
// friendlier names for common fields; the rest drop "_id" and underscores
const FIELD: Record<string, string> = { next_follow_up: "follow-up date", lost_reason: "reason lost", assignee_id: "assigned to", due_on: "due date", starts_on: "start date", ends_on: "end date", sales_level: "sales level" };
const MONEY = new Set(["amount", "list_amount", "gst_amount"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PAGE = 100;

export default async function History({ searchParams }: { searchParams: Promise<{ t?: string; who?: string; before?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const sb = await createClient();
  const person = sp.who && UUID.test(sp.who) ? sp.who : null;
  let q = sb.from("change_log").select("*").order("id", { ascending: false }).limit(PAGE);
  if (sp.t && sp.t in NAMES) q = q.eq("table_name", sp.t);
  if (sp.who === "team") q = q.not("actor_id", "is", null);
  if (sp.who === "site") q = q.is("actor_id", null);
  if (person) q = q.or(`actor_id.eq.${person},and(table_name.eq.profiles,row_id.eq.${person})`); // what they did, and changes to their account
  if (sp.before && /^\d+$/.test(sp.before)) q = q.lt("id", Number(sp.before));
  const [{ data: rows }, { data: staff }] = await Promise.all([q, sb.from("profiles").select("id, full_name, email").in("role", [...STAFF_ROLES]).order("full_name")]);

  // names for the ids inside old → new values (people, batches, courses, departments, projects)
  const ids = [...new Set((rows ?? []).flatMap((r) => Object.values((r.diff ?? {}) as Record<string, unknown[]>).flat()).filter((v): v is string => typeof v === "string" && UUID.test(v)))];
  const names = new Map<string, string>();
  if (ids.length) {
    const got = await Promise.all([
      sb.from("profiles").select("id, full_name, email").in("id", ids).then((r) => (r.data ?? []).map((x) => [x.id, x.full_name || x.email || "someone"] as const)),
      sb.from("batches").select("id, name").in("id", ids).then((r) => (r.data ?? []).map((x) => [x.id, x.name] as const)),
      sb.from("courses").select("id, title").in("id", ids).then((r) => (r.data ?? []).map((x) => [x.id, x.title] as const)),
      sb.from("departments").select("id, name").in("id", ids).then((r) => (r.data ?? []).map((x) => [x.id, x.name] as const)),
      sb.from("projects").select("id, name").in("id", ids).then((r) => (r.data ?? []).map((x) => [x.id, x.name] as const)),
    ]);
    for (const [k, v] of got.flat()) names.set(k, v);
  }
  const label = (k: string) => FIELD[k] ?? k.replace(/_id$/, "").replaceAll("_", " ");
  const show = (v: unknown, key: string): string => {
    if (v === null || v === undefined || v === "") return "empty";
    if (typeof v === "boolean") return v ? "yes" : "no";
    if (typeof v === "number" && MONEY.has(key)) return paise(v);
    if (typeof v === "string" && UUID.test(v)) return names.get(v) ?? "someone";
    if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)) return when(v);
    if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return day(v);
    if (Array.isArray(v)) return v.join(", ") || "empty";
    return typeof v === "object" ? "updated" : String(v).replaceAll("_", " ");
  };
  // "assigned to Kiran", "status: new → interested"; long text that wasn't kept just says it changed
  const phrase = (table: string, key: string, d?: unknown[]) => {
    if (!d) return `${label(key)} changed`;
    const [a, b] = d;
    if (key === "owner_id" && table === "enquiries") return b ? `assigned to ${show(b, key)}` : "unassigned";
    if (key === "batch_id" && table === "enrolments") return b ? `moved to ${show(b, key)}` : "taken out of the batch";
    if (key === "published" || key === "published_at") return b ? "published" : "unpublished";
    if (a === null || a === undefined || a === "") return `${label(key)} set to ${show(b, key)}`;
    return `${label(key)}: ${show(a, key)} → ${show(b, key)}`;
  };
  const who = person ? staff?.find((p) => p.id === person) : null;
  const keep = new URLSearchParams(Object.entries({ t: sp.t, who: sp.who }).filter(([, v]) => v) as [string, string][]);
  return (
    <>
      <PageTitle title={who ? `Activity: ${who.full_name || who.email}` : "Change history"} sub={who ? "Everything they added, changed or deleted, and changes to their account." : "Who added, changed or deleted what, with old and new values."} />
      <form className="card mb-6 flex flex-wrap gap-3">
        <select className="input max-w-xs" name="t" defaultValue={sp.t ?? ""} aria-label="What"><option value="">Everything</option>
          {Object.entries(NAMES).map(([k, v]) => <option key={k} value={k}>{PLURAL[v] ?? `${v}s`}</option>)}</select>
        <select className="input max-w-xs" name="who" defaultValue={sp.who ?? ""} aria-label="Who"><option value="">Anyone</option><option value="team">Arka team</option><option value="site">Website & system</option>
          <optgroup label="Person">{(staff ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}</optgroup></select>
        <button className="btn">Filter</button>
      </form>
      <section className="card overflow-x-auto p-0">
        <table className="table"><thead><tr><th>When</th><th>Who</th><th>What happened</th></tr></thead>
          <tbody>{(rows ?? []).map((r) => {
            const href = r.row_id && r.action !== "delete" ? LINK[r.table_name]?.(r.row_id) : undefined;
            const thing = <>{NAMES[r.table_name] ?? r.table_name}{r.label ? <> <b>“{r.label}”</b></> : null}</>;
            const diff = (r.diff ?? {}) as Record<string, unknown[]>;
            const changes = r.action === "update" ? r.changed.map((k) => phrase(r.table_name, k, diff[k])) : [];
            return (
              <tr key={r.id} className="align-top">
                <td className="whitespace-nowrap">{when(r.at)}</td>
                <td>{r.actor_name ?? <span className="text-slate-500">{r.table_name === "enquiries" || r.table_name === "profiles" ? "Website visitor" : "System"}</span>}</td>
                <td className={r.action === "delete" ? "text-red-700" : undefined}>{href ? <a className="hover:underline" href={href}>{thing}</a> : thing} {changes.length ? "" : VERB[r.action as keyof typeof VERB]}
                  {changes.length ? <p className="text-sm text-slate-600">{changes.join(" · ")}</p> : null}</td>
              </tr>);
          })}</tbody></table>
        {!rows?.length ? <p className="muted p-5">Nothing recorded{who ? " for this person" : ""} yet. Changes are tracked from 12 Dec 2026; old and new values from 24 Dec 2026.</p> : null}
      </section>
      {rows?.length === PAGE ? <p className="mt-4 text-center"><a className="btn-ghost" href={`/admin/history?${keep.toString()}${keep.size ? "&" : ""}before=${rows[rows.length - 1].id}`}>Older changes →</a></p> : null}
    </>
  );
}
